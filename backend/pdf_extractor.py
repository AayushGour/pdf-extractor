import io
import logging
from typing import Dict, Any, List, Optional
import asyncio
from pathlib import Path

# PDF libraries
import pdfplumber
from PyPDF2 import PdfReader
from pdf2image import convert_from_bytes
import pytesseract
from PIL import Image
import cv2
import numpy as np

# AI enhancement
from emergentintegrations.llm.chat import LlmChat, UserMessage
import os
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger(__name__)

class PDFExtractor:
    def __init__(self):
        self.api_key = os.environ.get('EMERGENT_LLM_KEY', '')
        
    async def extract(self, pdf_bytes: bytes, filename: str, use_ocr: bool = True) -> Dict[str, Any]:
        """
        Extract content from PDF following Adobe PDF Extract API structure.
        """
        try:
            # Extract basic structure
            pdf_data = await self._extract_basic_structure(pdf_bytes)
            
            # Extract text with positioning
            text_elements = await self._extract_text_elements(pdf_bytes)
            
            # Extract tables
            table_elements = await self._extract_tables(pdf_bytes)
            
            # Extract images
            image_elements = await self._extract_images(pdf_bytes)
            
            # OCR if needed
            if use_ocr:
                ocr_elements = await self._extract_ocr_text(pdf_bytes)
                text_elements.extend(ocr_elements)
            
            # Combine all elements
            all_elements = text_elements + table_elements + image_elements
            
            # Sort by reading order
            all_elements = sorted(all_elements, key=lambda x: (x['page'], x.get('readingOrder', 999)))
            
            # Enhance structure with AI
            enhanced_elements = await self._enhance_with_ai(all_elements, filename)
            
            # Build Adobe-compatible response
            response = {
                "document": {
                    "metadata": pdf_data['metadata'],
                    "elements": enhanced_elements,
                    "pages": pdf_data['pages']
                }
            }
            
            return response
            
        except Exception as e:
            logger.error(f"Extraction error for {filename}: {str(e)}")
            raise
    
    async def _extract_basic_structure(self, pdf_bytes: bytes) -> Dict[str, Any]:
        """Extract basic PDF structure and metadata"""
        pdf_stream = io.BytesIO(pdf_bytes)
        reader = PdfReader(pdf_stream)
        
        metadata = {
            "title": reader.metadata.get('/Title', '') if reader.metadata else '',
            "author": reader.metadata.get('/Author', '') if reader.metadata else '',
            "subject": reader.metadata.get('/Subject', '') if reader.metadata else '',
            "keywords": reader.metadata.get('/Keywords', '') if reader.metadata else '',
            "creator": reader.metadata.get('/Creator', '') if reader.metadata else '',
            "producer": reader.metadata.get('/Producer', '') if reader.metadata else '',
            "creationDate": str(reader.metadata.get('/CreationDate', '')) if reader.metadata else '',
            "modDate": str(reader.metadata.get('/ModDate', '')) if reader.metadata else '',
            "pdfVersion": reader.pdf_header if hasattr(reader, 'pdf_header') else '',
            "pageCount": len(reader.pages)
        }
        
        pages = []
        for i, page in enumerate(reader.pages):
            mediabox = page.mediabox
            pages.append({
                "number": i + 1,
                "width": float(mediabox.width),
                "height": float(mediabox.height),
                "elements": []
            })
        
        return {"metadata": metadata, "pages": pages}
    
    async def _extract_text_elements(self, pdf_bytes: bytes) -> List[Dict[str, Any]]:
        """Extract text elements with positioning and styling"""
        elements = []
        pdf_stream = io.BytesIO(pdf_bytes)
        
        with pdfplumber.open(pdf_stream) as pdf:
            for page_num, page in enumerate(pdf.pages, start=1):
                # Extract words with positioning
                words = page.extract_words()
                
                # Group words into text blocks
                text_blocks = self._group_words_into_blocks(words)
                
                for idx, block in enumerate(text_blocks):
                    element = {
                        "type": self._classify_text_type(block['text'], block.get('font_size', 12)),
                        "id": f"text_{page_num}_{idx}",
                        "bbox": [block['x0'], block['top'], block['x1'], block['bottom']],
                        "page": page_num,
                        "text": block['text'],
                        "font": {
                            "name": block.get('font_name', 'Unknown'),
                            "size": block.get('font_size', 12),
                            "color": "#000000",
                            "style": "normal"
                        },
                        "style": {
                            "bold": False,
                            "italic": False,
                            "underline": False
                        },
                        "readingOrder": idx
                    }
                    elements.append(element)
        
        return elements
    
    def _group_words_into_blocks(self, words: List[Dict]) -> List[Dict[str, Any]]:
        """Group words into text blocks based on proximity"""
        if not words:
            return []
        
        blocks = []
        current_block = None
        y_threshold = 5  # pixels
        
        for word in sorted(words, key=lambda w: (w['top'], w['x0'])):
            if current_block is None:
                current_block = {
                    'text': word['text'],
                    'x0': word['x0'],
                    'x1': word['x1'],
                    'top': word['top'],
                    'bottom': word['bottom'],
                    'font_name': word.get('fontname', 'Unknown'),
                    'font_size': word.get('height', 12)
                }
            else:
                # Check if word is on same line
                if abs(word['top'] - current_block['top']) < y_threshold:
                    current_block['text'] += ' ' + word['text']
                    current_block['x1'] = max(current_block['x1'], word['x1'])
                    current_block['bottom'] = max(current_block['bottom'], word['bottom'])
                else:
                    blocks.append(current_block)
                    current_block = {
                        'text': word['text'],
                        'x0': word['x0'],
                        'x1': word['x1'],
                        'top': word['top'],
                        'bottom': word['bottom'],
                        'font_name': word.get('fontname', 'Unknown'),
                        'font_size': word.get('height', 12)
                    }
        
        if current_block:
            blocks.append(current_block)
        
        return blocks
    
    def _classify_text_type(self, text: str, font_size: float) -> str:
        """Classify text type based on content and style"""
        text_lower = text.lower().strip()
        
        # Heading detection
        if font_size > 16:
            return "heading"
        elif font_size > 14:
            return "heading"
        
        # List detection
        if text_lower.startswith(('•', '-', '*', '1.', '2.', 'a)', 'i)')):
            return "list"
        
        # Footer detection
        if any(keyword in text_lower for keyword in ['page', 'copyright', '©']):
            return "footnote"
        
        return "paragraph"
    
    async def _extract_tables(self, pdf_bytes: bytes) -> List[Dict[str, Any]]:
        """Extract tables with cell structure"""
        elements = []
        pdf_stream = io.BytesIO(pdf_bytes)
        
        with pdfplumber.open(pdf_stream) as pdf:
            for page_num, page in enumerate(pdf.pages, start=1):
                tables = page.extract_tables()
                
                for table_idx, table_data in enumerate(tables):
                    if not table_data:
                        continue
                    
                    # Build table structure
                    rows = []
                    for row_data in table_data:
                        cells = []
                        for cell_text in row_data:
                            cells.append({
                                "text": cell_text or "",
                                "bbox": [0, 0, 0, 0],  # pdfplumber doesn't provide cell bbox
                                "rowSpan": 1,
                                "colSpan": 1,
                                "style": {}
                            })
                        rows.append({"cells": cells})
                    
                    element = {
                        "type": "table",
                        "id": f"table_{page_num}_{table_idx}",
                        "bbox": [0, 0, page.width, page.height],
                        "page": page_num,
                        "readingOrder": 1000 + table_idx,
                        "table": {
                            "rows": rows,
                            "format": "csv"
                        }
                    }
                    elements.append(element)
        
        return elements
    
    async def _extract_images(self, pdf_bytes: bytes) -> List[Dict[str, Any]]:
        """Extract images from PDF"""
        elements = []
        pdf_stream = io.BytesIO(pdf_bytes)
        
        try:
            reader = PdfReader(pdf_stream)
            
            for page_num, page in enumerate(reader.pages, start=1):
                # Check if page has Resources and XObject
                if '/Resources' in page and '/XObject' in page['/Resources']:
                    try:
                        x_objects = page['/Resources']['/XObject'].get_object()
                        
                        for idx, obj_name in enumerate(x_objects):
                            try:
                                obj = x_objects[obj_name]
                                
                                if obj.get('/Subtype') == '/Image':
                                    element = {
                                        "type": "image",
                                        "id": f"image_{page_num}_{idx}",
                                        "bbox": [0, 0, 100, 100],
                                        "page": page_num,
                                        "readingOrder": 2000 + idx,
                                        "image": {
                                            "id": f"img_{page_num}_{idx}",
                                            "page": page_num,
                                            "bbox": [0, 0, 100, 100],
                                            "width": obj.get('/Width', 0),
                                            "height": obj.get('/Height', 0),
                                            "format": "png",
                                            "url": f"image_{page_num}_{idx}.png"
                                        }
                                    }
                                    elements.append(element)
                            except Exception as e:
                                logger.warning(f"Error processing image object {obj_name}: {str(e)}")
                                continue
                    except Exception as e:
                        logger.warning(f"Error accessing XObjects on page {page_num}: {str(e)}")
                        continue
        except Exception as e:
            logger.warning(f"Error extracting images: {str(e)}")
        
        return elements
    
    async def _extract_ocr_text(self, pdf_bytes: bytes) -> List[Dict[str, Any]]:
        """Extract text from scanned PDFs using OCR"""
        elements = []
        
        try:
            # Convert PDF to images
            images = convert_from_bytes(pdf_bytes, dpi=300)
            
            for page_num, image in enumerate(images, start=1):
                # Convert PIL to OpenCV format
                img_array = np.array(image)
                
                # Preprocess image for better OCR
                gray = cv2.cvtColor(img_array, cv2.COLOR_RGB2GRAY)
                
                # Apply thresholding
                _, thresh = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
                
                # OCR
                ocr_data = pytesseract.image_to_data(thresh, output_type=pytesseract.Output.DICT)
                
                # Group OCR results
                for i, text in enumerate(ocr_data['text']):
                    if text.strip():
                        conf = int(ocr_data['conf'][i])
                        if conf > 30:  # Confidence threshold
                            element = {
                                "type": "paragraph",
                                "id": f"ocr_{page_num}_{i}",
                                "bbox": [
                                    ocr_data['left'][i],
                                    ocr_data['top'][i],
                                    ocr_data['left'][i] + ocr_data['width'][i],
                                    ocr_data['top'][i] + ocr_data['height'][i]
                                ],
                                "page": page_num,
                                "text": text,
                                "font": {
                                    "name": "OCR",
                                    "size": ocr_data['height'][i],
                                    "color": "#000000",
                                    "style": "normal"
                                },
                                "style": {
                                    "bold": False,
                                    "italic": False,
                                    "underline": False
                                },
                                "readingOrder": 3000 + i,
                                "ocr_confidence": conf
                            }
                            elements.append(element)
        
        except Exception as e:
            logger.warning(f"OCR extraction failed: {str(e)}")
        
        return elements
    
    async def _enhance_with_ai(self, elements: List[Dict[str, Any]], filename: str) -> List[Dict[str, Any]]:
        """Enhance extraction with AI to improve structure detection"""
        try:
            if not self.api_key or not elements:
                return elements
            
            # Prepare text for AI analysis
            text_content = "\n\n".join([
                f"[{elem['type']}] {elem.get('text', '')}" 
                for elem in elements if elem.get('text')
            ][:50])  # Limit to first 50 elements
            
            # Use AI to refine structure classification
            chat = LlmChat(
                api_key=self.api_key,
                session_id=f"pdf_extract_{filename}",
                system_message="You are an expert at analyzing document structure. Classify text elements as: heading, paragraph, list, table, footnote, or image caption."
            ).with_model("openai", "gpt-5-mini")
            
            prompt = f"""Analyze this document content and identify any headings, lists, or special elements that might have been misclassified:

{text_content}

Respond with a JSON array of corrections in format: [{"index": 0, "correct_type": "heading"}]
Only include elements that need correction. If all classifications look correct, return an empty array []."""
            
            message = UserMessage(text=prompt)
            response = await chat.send_message(message)
            
            # Apply AI corrections
            try:
                import json
                corrections = json.loads(response)
                for correction in corrections:
                    idx = correction.get('index')
                    if idx is not None and idx < len(elements):
                        elements[idx]['type'] = correction.get('correct_type', elements[idx]['type'])
            except:
                pass
            
        except Exception as e:
            logger.warning(f"AI enhancement failed: {str(e)}")
        
        return elements