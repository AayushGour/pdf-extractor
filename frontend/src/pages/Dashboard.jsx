import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { Upload, FileText, Download, Loader2, CheckCircle, XCircle, Eye, Trash2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import PDFViewer from "@/components/PDFViewer";
import ExtractionResult from "@/components/ExtractionResult";
import JobsList from "@/components/JobsList";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

const Dashboard = () => {
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const [extractionResult, setExtractionResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [currentPDF, setCurrentPDF] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [activeTab, setActiveTab] = useState("upload");
  const [batchJobs, setBatchJobs] = useState([]);
  const [processingBatch, setProcessingBatch] = useState(false);

  useEffect(() => {
    loadJobs();
  }, []);

  const loadJobs = async () => {
    try {
      const response = await axios.get(`${API}/jobs`);
      setJobs(response.data);
    } catch (error) {
      console.error("Failed to load jobs", error);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files).filter(
      (file) => file.type === "application/pdf"
    );
    setSelectedFiles(files);
  };

  const handleFileSelect = (e) => {
    const files = Array.from(e.target.files).filter(
      (file) => file.type === "application/pdf"
    );
    setSelectedFiles(files);
  };

  const handleSingleExtract = async () => {
    if (selectedFiles.length === 0) {
      toast.error("Please select a PDF file");
      return;
    }

    const file = selectedFiles[0];
    setLoading(true);
    setExtractionResult(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("use_ocr", "true");

      const response = await axios.post(`${API}/extract`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      setExtractionResult(response.data);
      setCurrentPDF(file);
      setActiveTab("result");
      toast.success("PDF extracted successfully!");
      loadJobs();
    } catch (error) {
      console.error("Extraction failed:", error);
      toast.error("Extraction failed: " + (error.response?.data?.detail || error.message));
    } finally {
      setLoading(false);
    }
  };

  const handleBatchExtract = async () => {
    if (selectedFiles.length === 0) {
      toast.error("Please select PDF files");
      return;
    }

    setProcessingBatch(true);
    setBatchJobs([]);

    try {
      const formData = new FormData();
      selectedFiles.forEach((file) => {
        formData.append("files", file);
      });
      formData.append("use_ocr", "true");

      const response = await axios.post(`${API}/extract-batch`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      setBatchJobs(response.data.job_ids);
      toast.success(`Processing ${response.data.job_ids.length} files`);
      setActiveTab("jobs");
      
      // Poll for job completion
      pollBatchJobs(response.data.job_ids);
    } catch (error) {
      console.error("Batch extraction failed:", error);
      toast.error("Batch extraction failed: " + (error.response?.data?.detail || error.message));
    } finally {
      setProcessingBatch(false);
    }
  };

  const pollBatchJobs = async (jobIds) => {
    const interval = setInterval(async () => {
      try {
        await loadJobs();
        
        // Check if all jobs are completed
        const response = await axios.get(`${API}/jobs`);
        const batchJobsStatus = response.data.filter(job => jobIds.includes(job.id));
        const allCompleted = batchJobsStatus.every(job => job.status !== "processing");
        
        if (allCompleted) {
          clearInterval(interval);
          toast.success("All batch jobs completed!");
        }
      } catch (error) {
        console.error("Failed to poll jobs", error);
      }
    }, 3000);

    // Stop polling after 5 minutes
    setTimeout(() => clearInterval(interval), 300000);
  };

  const downloadJSON = () => {
    if (!extractionResult) return;
    
    const blob = new Blob([JSON.stringify(extractionResult, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `extraction_result_${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("JSON downloaded successfully");
  };

  const downloadText = () => {
    if (!extractionResult) return;
    
    const elements = extractionResult.document?.elements || [];
    const text = elements
      .filter(el => el.text)
      .map(el => el.text)
      .join("\n\n");
    
    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `extraction_text_${Date.now()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Text downloaded successfully");
  };

  const viewJobResult = async (jobId) => {
    try {
      const response = await axios.get(`${API}/jobs/${jobId}`);
      if (response.data.result) {
        setExtractionResult(response.data.result);
        setActiveTab("result");
      } else {
        toast.error("No result available yet");
      }
    } catch (error) {
      toast.error("Failed to load job result");
    }
  };

  const deleteJob = async (jobId) => {
    try {
      await axios.delete(`${API}/jobs/${jobId}`);
      toast.success("Job deleted");
      loadJobs();
    } catch (error) {
      toast.error("Failed to delete job");
    }
  };

  return (
    <div className="min-h-screen p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-5xl font-bold mb-3" style={{ fontFamily: 'Space Grotesk, sans-serif' }}>
            <span className="bg-clip-text text-transparent bg-gradient-to-r from-blue-400 via-cyan-400 to-teal-400">
              PDF Extraction Studio
            </span>
          </h1>
          <p className="text-lg text-slate-400">
            Enterprise-grade PDF extraction powered by AI • Adobe-compatible output
          </p>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-3 mb-6 bg-slate-800/50 backdrop-blur-sm border border-slate-700" data-testid="main-tabs">
            <TabsTrigger value="upload" className="data-[state=active]:bg-blue-600" data-testid="upload-tab">
              <Upload className="w-4 h-4 mr-2" />
              Upload
            </TabsTrigger>
            <TabsTrigger value="result" className="data-[state=active]:bg-blue-600" data-testid="result-tab">
              <Eye className="w-4 h-4 mr-2" />
              Results
            </TabsTrigger>
            <TabsTrigger value="jobs" className="data-[state=active]:bg-blue-600" data-testid="jobs-tab">
              <FileText className="w-4 h-4 mr-2" />
              History ({jobs.length})
            </TabsTrigger>
          </TabsList>

          {/* Upload Tab */}
          <TabsContent value="upload" data-testid="upload-content">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Upload Area */}
              <Card className="bg-slate-800/40 backdrop-blur-sm border-slate-700 shadow-xl">
                <CardHeader>
                  <CardTitle className="text-2xl" style={{ fontFamily: 'Space Grotesk, sans-serif' }}>Upload PDF</CardTitle>
                  <CardDescription>Drag and drop or select PDF files to extract</CardDescription>
                </CardHeader>
                <CardContent>
                  <div
                    data-testid="dropzone"
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    className={`border-2 border-dashed rounded-xl p-12 text-center transition-all duration-300 ${
                      isDragging
                        ? "border-blue-500 bg-blue-500/10 scale-105"
                        : "border-slate-600 bg-slate-900/30 hover:border-slate-500"
                    }`}
                  >
                    <Upload className={`w-16 h-16 mx-auto mb-4 transition-colors ${
                      isDragging ? "text-blue-400" : "text-slate-400"
                    }`} />
                    <h3 className="text-xl font-semibold mb-2">Drop PDF files here</h3>
                    <p className="text-slate-400 mb-4">or click to browse</p>
                    <input
                      type="file"
                      multiple
                      accept=".pdf"
                      onChange={handleFileSelect}
                      className="hidden"
                      id="file-upload"
                      data-testid="file-input"
                    />
                    <label htmlFor="file-upload">
                      <Button variant="outline" className="cursor-pointer" as="span" data-testid="browse-button">
                        Browse Files
                      </Button>
                    </label>
                  </div>

                  {selectedFiles.length > 0 && (
                    <div className="mt-6" data-testid="selected-files-list">
                      <h4 className="font-semibold mb-3 text-lg">Selected Files ({selectedFiles.length})</h4>
                      <div className="space-y-2 max-h-48 overflow-y-auto">
                        {selectedFiles.map((file, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between p-3 bg-slate-900/50 rounded-lg border border-slate-700"
                            data-testid={`file-item-${idx}`}
                          >
                            <div className="flex items-center">
                              <FileText className="w-5 h-5 mr-3 text-blue-400" />
                              <span className="text-sm">{file.name}</span>
                            </div>
                            <span className="text-xs text-slate-400">
                              {(file.size / 1024 / 1024).toFixed(2)} MB
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="mt-6 flex gap-3">
                    <Button
                      onClick={handleSingleExtract}
                      disabled={loading || selectedFiles.length === 0}
                      className="flex-1 bg-blue-600 hover:bg-blue-700"
                      data-testid="single-extract-button"
                    >
                      {loading ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Processing...
                        </>
                      ) : (
                        <>
                          <FileText className="w-4 h-4 mr-2" />
                          Extract Single
                        </>
                      )}
                    </Button>
                    <Button
                      onClick={handleBatchExtract}
                      disabled={processingBatch || selectedFiles.length === 0}
                      variant="outline"
                      className="flex-1"
                      data-testid="batch-extract-button"
                    >
                      {processingBatch ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                          Processing...
                        </>
                      ) : (
                        <>
                          <Upload className="w-4 h-4 mr-2" />
                          Batch Extract ({selectedFiles.length})
                        </>
                      )}
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {/* Info Card */}
              <Card className="bg-slate-800/40 backdrop-blur-sm border-slate-700 shadow-xl">
                <CardHeader>
                  <CardTitle className="text-2xl" style={{ fontFamily: 'Space Grotesk, sans-serif' }}>Features</CardTitle>
                  <CardDescription>What makes our extraction powerful</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-6">
                    <div className="flex items-start">
                      <div className="w-10 h-10 rounded-lg bg-blue-500/20 flex items-center justify-center mr-4 flex-shrink-0">
                        <FileText className="w-5 h-5 text-blue-400" />
                      </div>
                      <div>
                        <h4 className="font-semibold mb-1">Full Document Structure</h4>
                        <p className="text-sm text-slate-400">
                          Extracts headers, footers, metadata, and reading order with Adobe-compatible output
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start">
                      <div className="w-10 h-10 rounded-lg bg-cyan-500/20 flex items-center justify-center mr-4 flex-shrink-0">
                        <CheckCircle className="w-5 h-5 text-cyan-400" />
                      </div>
                      <div>
                        <h4 className="font-semibold mb-1">OCR Support</h4>
                        <p className="text-sm text-slate-400">
                          Advanced OCR for scanned PDFs with high accuracy text recognition
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start">
                      <div className="w-10 h-10 rounded-lg bg-teal-500/20 flex items-center justify-center mr-4 flex-shrink-0">
                        <Eye className="w-5 h-5 text-teal-400" />
                      </div>
                      <div>
                        <h4 className="font-semibold mb-1">AI Enhancement</h4>
                        <p className="text-sm text-slate-400">
                          Powered by OpenAI GPT-5 mini for intelligent structure detection
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start">
                      <div className="w-10 h-10 rounded-lg bg-purple-500/20 flex items-center justify-center mr-4 flex-shrink-0">
                        <Download className="w-5 h-5 text-purple-400" />
                      </div>
                      <div>
                        <h4 className="font-semibold mb-1">Multiple Export Formats</h4>
                        <p className="text-sm text-slate-400">
                          Download results as JSON (Adobe format) or plain text
                        </p>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* Results Tab */}
          <TabsContent value="result" data-testid="result-content">
            {extractionResult ? (
              <div className="space-y-6">
                <Card className="bg-slate-800/40 backdrop-blur-sm border-slate-700">
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <div>
                        <CardTitle className="text-2xl" style={{ fontFamily: 'Space Grotesk, sans-serif' }}>Extraction Results</CardTitle>
                        <CardDescription>
                          Document: {extractionResult.document?.metadata?.title || "Untitled"} • 
                          {extractionResult.document?.metadata?.pageCount || 0} pages • 
                          {extractionResult.document?.elements?.length || 0} elements
                        </CardDescription>
                      </div>
                      <div className="flex gap-2">
                        <Button onClick={downloadJSON} variant="outline" size="sm" data-testid="download-json-button">
                          <Download className="w-4 h-4 mr-2" />
                          JSON
                        </Button>
                        <Button onClick={downloadText} variant="outline" size="sm" data-testid="download-text-button">
                          <Download className="w-4 h-4 mr-2" />
                          Text
                        </Button>
                      </div>
                    </div>
                  </CardHeader>
                </Card>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* PDF Preview */}
                  {currentPDF && (
                    <Card className="bg-slate-800/40 backdrop-blur-sm border-slate-700">
                      <CardHeader>
                        <CardTitle>Original PDF</CardTitle>
                      </CardHeader>
                      <CardContent>
                        <PDFViewer file={currentPDF} />
                      </CardContent>
                    </Card>
                  )}

                  {/* Extracted Content */}
                  <Card className="bg-slate-800/40 backdrop-blur-sm border-slate-700">
                    <CardHeader>
                      <CardTitle>Extracted Content</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <ExtractionResult result={extractionResult} />
                    </CardContent>
                  </Card>
                </div>
              </div>
            ) : (
              <Card className="bg-slate-800/40 backdrop-blur-sm border-slate-700">
                <CardContent className="py-12 text-center">
                  <FileText className="w-16 h-16 mx-auto mb-4 text-slate-600" />
                  <h3 className="text-xl font-semibold mb-2">No results yet</h3>
                  <p className="text-slate-400">Upload and extract a PDF to see results</p>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* Jobs Tab */}
          <TabsContent value="jobs" data-testid="jobs-content">
            <Card className="bg-slate-800/40 backdrop-blur-sm border-slate-700">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-2xl" style={{ fontFamily: 'Space Grotesk, sans-serif' }}>Extraction History</CardTitle>
                    <CardDescription>View and manage all extraction jobs</CardDescription>
                  </div>
                  <Button onClick={loadJobs} variant="outline" size="sm" data-testid="refresh-jobs-button">
                    <RefreshCw className="w-4 h-4 mr-2" />
                    Refresh
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                <JobsList 
                  jobs={jobs} 
                  onViewResult={viewJobResult} 
                  onDelete={deleteJob}
                />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
};

export default Dashboard;