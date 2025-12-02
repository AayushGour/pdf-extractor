import React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Eye, Trash2, Loader2, CheckCircle, XCircle, Clock } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";

const JobsList = ({ jobs, onViewResult, onDelete }) => {
  const getStatusIcon = (status) => {
    switch (status) {
      case "completed":
        return <CheckCircle className="w-4 h-4 text-green-400" />;
      case "failed":
        return <XCircle className="w-4 h-4 text-red-400" />;
      case "processing":
        return <Loader2 className="w-4 h-4 text-blue-400 animate-spin" />;
      default:
        return <Clock className="w-4 h-4 text-slate-400" />;
    }
  };

  const getStatusColor = (status) => {
    switch (status) {
      case "completed":
        return "bg-green-500/20 text-green-300 border-green-500/30";
      case "failed":
        return "bg-red-500/20 text-red-300 border-red-500/30";
      case "processing":
        return "bg-blue-500/20 text-blue-300 border-blue-500/30";
      default:
        return "bg-slate-500/20 text-slate-300 border-slate-500/30";
    }
  };

  const formatDate = (dateString) => {
    try {
      const date = new Date(dateString);
      return date.toLocaleString();
    } catch {
      return dateString;
    }
  };

  if (!jobs || jobs.length === 0) {
    return (
      <div className="text-center py-12" data-testid="no-jobs-message">
        <Clock className="w-16 h-16 mx-auto mb-4 text-slate-600" />
        <h3 className="text-xl font-semibold mb-2">No extraction history</h3>
        <p className="text-slate-400">Your extraction jobs will appear here</p>
      </div>
    );
  }

  return (
    <ScrollArea className="h-[600px] pr-4">
      <div className="space-y-3" data-testid="jobs-list">
        {jobs.map((job, idx) => (
          <div
            key={job.id}
            className="p-4 bg-slate-900/30 border border-slate-700 rounded-lg hover:border-slate-600 transition-colors"
            data-testid={`job-item-${idx}`}
          >
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-2">
                  {getStatusIcon(job.status)}
                  <h4 className="font-semibold">{job.filename}</h4>
                  <Badge variant="outline" className={getStatusColor(job.status)}>
                    {job.status}
                  </Badge>
                </div>
                <div className="text-xs text-slate-400 space-y-1">
                  <p>Created: {formatDate(job.created_at)}</p>
                  {job.completed_at && (
                    <p>Completed: {formatDate(job.completed_at)}</p>
                  )}
                  {job.error && (
                    <p className="text-red-400">Error: {job.error}</p>
                  )}
                </div>
              </div>
              <div className="flex gap-2">
                {job.status === "completed" && job.result && (
                  <Button
                    onClick={() => onViewResult(job.id)}
                    size="sm"
                    variant="outline"
                    data-testid={`view-result-${idx}`}
                  >
                    <Eye className="w-4 h-4" />
                  </Button>
                )}
                <Button
                  onClick={() => onDelete(job.id)}
                  size="sm"
                  variant="outline"
                  className="text-red-400 hover:text-red-300"
                  data-testid={`delete-job-${idx}`}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </ScrollArea>
  );
};

export default JobsList;