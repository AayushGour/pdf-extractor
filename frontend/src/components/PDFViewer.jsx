import React, { useState, useEffect } from "react";
import { FileText } from "lucide-react";

const PDFViewer = ({ file }) => {
  const [previewUrl, setPreviewUrl] = useState(null);

  useEffect(() => {
    if (file) {
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
      return () => URL.revokeObjectURL(url);
    }
  }, [file]);

  if (!previewUrl) {
    return (
      <div className="flex items-center justify-center h-96 bg-slate-900/50 rounded-lg">
        <FileText className="w-12 h-12 text-slate-600" />
      </div>
    );
  }

  return (
    <div className="relative h-[600px] bg-slate-900/50 rounded-lg overflow-hidden" data-testid="pdf-viewer">
      <iframe
        src={previewUrl}
        className="w-full h-full border-0"
        title="PDF Preview"
      />
    </div>
  );
};

export default PDFViewer;