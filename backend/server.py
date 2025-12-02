from fastapi import FastAPI, APIRouter, UploadFile, File, HTTPException, BackgroundTasks
from fastapi.responses import JSONResponse, FileResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional, Dict, Any
import uuid
from datetime import datetime, timezone
import io
import json
import asyncio

# Import PDF extraction modules
from pdf_extractor import PDFExtractor

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ.get('MONGO_URL', 'mongodb://localhost:27017')
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ.get('DB_NAME', 'test_database')]

# Create the main app without a prefix
app = FastAPI(title="PDF Extraction API")

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Initialize PDF Extractor
pdf_extractor = PDFExtractor()

# Create uploads directory
UPLOAD_DIR = ROOT_DIR / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)

# Define Models
class ExtractionJobCreate(BaseModel):
    filename: str

class ExtractionJob(BaseModel):
    model_config = ConfigDict(extra="ignore")
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    filename: str
    status: str = "processing"  # processing, completed, failed
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    completed_at: Optional[datetime] = None
    result: Optional[Dict[str, Any]] = None
    error: Optional[str] = None

class BatchExtractionResponse(BaseModel):
    job_ids: List[str]
    message: str

# Routes
@api_router.get("/")
async def root():
    return {"message": "PDF Extraction API - Ready", "version": "1.0.0"}

@api_router.post("/extract", response_model=Dict[str, Any])
async def extract_pdf(
    file: UploadFile = File(...),
    use_ocr: bool = True
):
    """
    Extract content from a single PDF file.
    Returns Adobe-compatible JSON structure.
    """
    if not file.filename.endswith('.pdf'):
        raise HTTPException(status_code=400, detail="Only PDF files are allowed")
    
    try:
        # Read PDF file
        pdf_bytes = await file.read()
        
        # Extract content
        result = await pdf_extractor.extract(pdf_bytes, file.filename, use_ocr)
        
        # Store in database
        job = ExtractionJob(
            filename=file.filename,
            status="completed",
            completed_at=datetime.now(timezone.utc),
            result=result
        )
        doc = job.model_dump()
        doc['created_at'] = doc['created_at'].isoformat()
        if doc['completed_at']:
            doc['completed_at'] = doc['completed_at'].isoformat()
        await db.extraction_jobs.insert_one(doc)
        
        return result
        
    except Exception as e:
        logging.error(f"Extraction error: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Extraction failed: {str(e)}")

async def process_batch_file(file_data: bytes, filename: str, job_id: str, use_ocr: bool):
    """Background task to process a single file in batch"""
    try:
        result = await pdf_extractor.extract(file_data, filename, use_ocr)
        
        await db.extraction_jobs.update_one(
            {"id": job_id},
            {
                "$set": {
                    "status": "completed",
                    "completed_at": datetime.now(timezone.utc).isoformat(),
                    "result": result
                }
            }
        )
    except Exception as e:
        await db.extraction_jobs.update_one(
            {"id": job_id},
            {
                "$set": {
                    "status": "failed",
                    "completed_at": datetime.now(timezone.utc).isoformat(),
                    "error": str(e)
                }
            }
        )

@api_router.post("/extract-batch", response_model=BatchExtractionResponse)
async def extract_batch(
    background_tasks: BackgroundTasks,
    files: List[UploadFile] = File(...),
    use_ocr: bool = True
):
    """
    Extract content from multiple PDF files.
    Returns job IDs for tracking.
    """
    job_ids = []
    
    for file in files:
        if not file.filename.endswith('.pdf'):
            continue
            
        # Create job
        job_id = str(uuid.uuid4())
        job = {
            "id": job_id,
            "filename": file.filename,
            "status": "processing",
            "created_at": datetime.now(timezone.utc).isoformat(),
            "completed_at": None,
            "result": None,
            "error": None
        }
        await db.extraction_jobs.insert_one(job)
        job_ids.append(job_id)
        
        # Read file and schedule background processing
        file_data = await file.read()
        background_tasks.add_task(process_batch_file, file_data, file.filename, job_id, use_ocr)
    
    return BatchExtractionResponse(
        job_ids=job_ids,
        message=f"Processing {len(job_ids)} files"
    )

@api_router.get("/jobs/{job_id}", response_model=ExtractionJob)
async def get_job(job_id: str):
    """
    Get extraction job status and result.
    """
    job = await db.extraction_jobs.find_one({"id": job_id}, {"_id": 0})
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    
    # Convert ISO strings back to datetime
    if isinstance(job.get('created_at'), str):
        job['created_at'] = datetime.fromisoformat(job['created_at'])
    if job.get('completed_at') and isinstance(job['completed_at'], str):
        job['completed_at'] = datetime.fromisoformat(job['completed_at'])
    
    return job

@api_router.get("/jobs", response_model=List[ExtractionJob])
async def get_jobs():
    """
    Get all extraction jobs.
    """
    jobs = await db.extraction_jobs.find({}, {"_id": 0}).sort("created_at", -1).to_list(100)
    
    for job in jobs:
        if isinstance(job.get('created_at'), str):
            job['created_at'] = datetime.fromisoformat(job['created_at'])
        if job.get('completed_at') and isinstance(job['completed_at'], str):
            job['completed_at'] = datetime.fromisoformat(job['completed_at'])
    
    return jobs

@api_router.delete("/jobs/{job_id}")
async def delete_job(job_id: str):
    """
    Delete an extraction job.
    """
    result = await db.extraction_jobs.delete_one({"id": job_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Job not found")
    return {"message": "Job deleted successfully"}

# Include the router in the main app
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()