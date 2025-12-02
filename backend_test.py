import requests
import sys
import json
import time
from datetime import datetime
from pathlib import Path
import io

class PDFExtractionAPITester:
    def __init__(self, base_url="https://pdf-genius-21.preview.emergentagent.com"):
        self.base_url = base_url
        self.api_url = f"{base_url}/api"
        self.tests_run = 0
        self.tests_passed = 0
        self.test_results = []

    def log_test(self, name, success, details=""):
        """Log test result"""
        self.tests_run += 1
        if success:
            self.tests_passed += 1
            print(f"✅ {name} - PASSED")
        else:
            print(f"❌ {name} - FAILED: {details}")
        
        self.test_results.append({
            "test": name,
            "status": "PASSED" if success else "FAILED",
            "details": details
        })

    def run_test(self, name, method, endpoint, expected_status, data=None, files=None):
        """Run a single API test"""
        url = f"{self.api_url}/{endpoint}"
        headers = {}
        
        print(f"\n🔍 Testing {name}...")
        print(f"   URL: {url}")
        
        try:
            if method == 'GET':
                response = requests.get(url, headers=headers, timeout=30)
            elif method == 'POST':
                if files:
                    response = requests.post(url, data=data, files=files, timeout=60)
                else:
                    headers['Content-Type'] = 'application/json'
                    response = requests.post(url, json=data, headers=headers, timeout=60)
            elif method == 'DELETE':
                response = requests.delete(url, headers=headers, timeout=30)

            success = response.status_code == expected_status
            details = f"Status: {response.status_code}"
            
            if not success:
                details += f", Expected: {expected_status}"
                try:
                    error_data = response.json()
                    details += f", Response: {error_data}"
                except:
                    details += f", Response: {response.text[:200]}"
            
            self.log_test(name, success, details)
            
            if success:
                try:
                    return response.json()
                except:
                    return {"status": "success"}
            else:
                return None

        except Exception as e:
            self.log_test(name, False, f"Exception: {str(e)}")
            return None

    def create_test_pdf(self):
        """Create a simple test PDF content"""
        # This creates a minimal PDF-like content for testing
        # In a real scenario, you'd use a proper PDF library
        test_content = b"""%PDF-1.4
1 0 obj
<<
/Type /Catalog
/Pages 2 0 R
>>
endobj

2 0 obj
<<
/Type /Pages
/Kids [3 0 R]
/Count 1
>>
endobj

3 0 obj
<<
/Type /Page
/Parent 2 0 R
/MediaBox [0 0 612 792]
/Contents 4 0 R
>>
endobj

4 0 obj
<<
/Length 44
>>
stream
BT
/F1 12 Tf
72 720 Td
(Hello World) Tj
ET
endstream
endobj

xref
0 5
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000206 00000 n 
trailer
<<
/Size 5
/Root 1 0 R
>>
startxref
300
%%EOF"""
        return test_content

    def test_api_health(self):
        """Test API health endpoint"""
        return self.run_test("API Health Check", "GET", "", 200)

    def test_single_pdf_extraction(self):
        """Test single PDF extraction"""
        test_pdf = self.create_test_pdf()
        files = {'file': ('test.pdf', io.BytesIO(test_pdf), 'application/pdf')}
        data = {'use_ocr': 'true'}
        
        result = self.run_test(
            "Single PDF Extraction", 
            "POST", 
            "extract", 
            200, 
            data=data, 
            files=files
        )
        
        if result:
            # Verify Adobe-compatible structure
            if 'document' in result:
                if 'metadata' in result['document'] and 'elements' in result['document']:
                    self.log_test("Adobe Schema Validation", True, "Contains document.metadata and document.elements")
                    return result
                else:
                    self.log_test("Adobe Schema Validation", False, "Missing required Adobe schema fields")
            else:
                self.log_test("Adobe Schema Validation", False, "Missing document root")
        
        return result

    def test_batch_pdf_extraction(self):
        """Test batch PDF extraction"""
        test_pdf1 = self.create_test_pdf()
        test_pdf2 = self.create_test_pdf()
        
        files = [
            ('files', ('test1.pdf', io.BytesIO(test_pdf1), 'application/pdf')),
            ('files', ('test2.pdf', io.BytesIO(test_pdf2), 'application/pdf'))
        ]
        data = {'use_ocr': 'true'}
        
        result = self.run_test(
            "Batch PDF Extraction", 
            "POST", 
            "extract-batch", 
            200, 
            data=data, 
            files=files
        )
        
        if result and 'job_ids' in result:
            self.log_test("Batch Job IDs Returned", True, f"Got {len(result['job_ids'])} job IDs")
            return result['job_ids']
        else:
            self.log_test("Batch Job IDs Returned", False, "No job_ids in response")
            return []

    def test_job_status(self, job_id):
        """Test job status retrieval"""
        return self.run_test(f"Job Status ({job_id[:8]}...)", "GET", f"jobs/{job_id}", 200)

    def test_jobs_list(self):
        """Test jobs listing"""
        return self.run_test("Jobs List", "GET", "jobs", 200)

    def test_job_deletion(self, job_id):
        """Test job deletion"""
        return self.run_test(f"Job Deletion ({job_id[:8]}...)", "DELETE", f"jobs/{job_id}", 200)

    def test_invalid_file_upload(self):
        """Test invalid file upload"""
        files = {'file': ('test.txt', io.BytesIO(b'not a pdf'), 'text/plain')}
        result = self.run_test(
            "Invalid File Upload", 
            "POST", 
            "extract", 
            400, 
            files=files
        )
        return result

    def wait_for_job_completion(self, job_ids, max_wait=60):
        """Wait for batch jobs to complete"""
        print(f"\n⏳ Waiting for {len(job_ids)} jobs to complete...")
        start_time = time.time()
        
        while time.time() - start_time < max_wait:
            jobs_response = self.run_test("Check Job Status", "GET", "jobs", 200)
            if jobs_response:
                completed_jobs = [job for job in jobs_response if job['id'] in job_ids and job['status'] != 'processing']
                if len(completed_jobs) == len(job_ids):
                    print(f"✅ All {len(job_ids)} jobs completed")
                    return completed_jobs
            
            time.sleep(3)
        
        print(f"⚠️ Timeout waiting for jobs to complete")
        return []

    def run_comprehensive_test(self):
        """Run all tests"""
        print("🚀 Starting PDF Extraction API Tests")
        print("=" * 50)
        
        # Test API health
        self.test_api_health()
        
        # Test single extraction
        single_result = self.test_single_pdf_extraction()
        
        # Test batch extraction
        job_ids = self.test_batch_pdf_extraction()
        
        # Wait for batch jobs and test job status
        if job_ids:
            completed_jobs = self.wait_for_job_completion(job_ids)
            
            # Test individual job status
            for job_id in job_ids[:2]:  # Test first 2 jobs
                self.test_job_status(job_id)
        
        # Test jobs listing
        jobs_list = self.test_jobs_list()
        
        # Test invalid file upload
        self.test_invalid_file_upload()
        
        # Test job deletion (if we have jobs)
        if jobs_list and len(jobs_list) > 0:
            # Delete the first job for testing
            self.test_job_deletion(jobs_list[0]['id'])
        
        # Print summary
        print("\n" + "=" * 50)
        print(f"📊 Test Summary: {self.tests_passed}/{self.tests_run} tests passed")
        
        if self.tests_passed == self.tests_run:
            print("🎉 All tests passed!")
            return 0
        else:
            print("❌ Some tests failed")
            return 1

def main():
    tester = PDFExtractionAPITester()
    return tester.run_comprehensive_test()

if __name__ == "__main__":
    sys.exit(main())