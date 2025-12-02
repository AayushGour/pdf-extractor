import React, { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { FileText, Table, Image as ImageIcon, List, Hash } from "lucide-react";

const ExtractionResult = ({ result }) => {
  const [activeView, setActiveView] = useState("elements");

  if (!result || !result.document) {
    return <div className="text-slate-400">No data available</div>;
  }

  const { metadata, elements, pages } = result.document;

  const getElementIcon = (type) => {
    switch (type) {
      case "heading":
        return <Hash className="w-4 h-4" />;
      case "table":
        return <Table className="w-4 h-4" />;
      case "image":
        return <ImageIcon className="w-4 h-4" />;
      case "list":
        return <List className="w-4 h-4" />;
      default:
        return <FileText className="w-4 h-4" />;
    }
  };

  const getTypeColor = (type) => {
    const colors = {
      heading: "bg-blue-500/20 text-blue-300 border-blue-500/30",
      paragraph: "bg-slate-500/20 text-slate-300 border-slate-500/30",
      table: "bg-green-500/20 text-green-300 border-green-500/30",
      image: "bg-purple-500/20 text-purple-300 border-purple-500/30",
      list: "bg-yellow-500/20 text-yellow-300 border-yellow-500/30",
      footnote: "bg-orange-500/20 text-orange-300 border-orange-500/30",
    };
    return colors[type] || colors.paragraph;
  };

  return (
    <div className="space-y-4" data-testid="extraction-result">
      <Tabs value={activeView} onValueChange={setActiveView}>
        <TabsList className="grid w-full grid-cols-3 bg-slate-900/50" data-testid="result-view-tabs">
          <TabsTrigger value="elements" data-testid="elements-tab">Elements</TabsTrigger>
          <TabsTrigger value="metadata" data-testid="metadata-tab">Metadata</TabsTrigger>
          <TabsTrigger value="json" data-testid="json-tab">JSON</TabsTrigger>
        </TabsList>

        <TabsContent value="elements" className="mt-4" data-testid="elements-content">
          <ScrollArea className="h-[500px] pr-4">
            <Accordion type="single" collapsible className="space-y-2">
              {elements && elements.length > 0 ? (
                elements.map((element, idx) => (
                  <AccordionItem
                    key={idx}
                    value={`item-${idx}`}
                    className="border border-slate-700 rounded-lg bg-slate-900/30"
                    data-testid={`element-item-${idx}`}
                  >
                    <AccordionTrigger className="px-4 hover:no-underline">
                      <div className="flex items-center gap-3">
                        <div className={`p-2 rounded-md ${getTypeColor(element.type)}`}>
                          {getElementIcon(element.type)}
                        </div>
                        <div className="text-left flex-1">
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className={getTypeColor(element.type)}>
                              {element.type}
                            </Badge>
                            <span className="text-xs text-slate-400">Page {element.page}</span>
                          </div>
                          {element.text && (
                            <p className="text-sm mt-1 line-clamp-1">{element.text}</p>
                          )}
                        </div>
                      </div>
                    </AccordionTrigger>
                    <AccordionContent className="px-4 pb-4">
                      <div className="space-y-3">
                        {element.text && (
                          <div>
                            <span className="text-xs text-slate-400">Text:</span>
                            <p className="text-sm mt-1 bg-slate-900/50 p-3 rounded-md">
                              {element.text}
                            </p>
                          </div>
                        )}
                        {element.table && (
                          <div>
                            <span className="text-xs text-slate-400">Table Data:</span>
                            <div className="mt-2 overflow-x-auto">
                              <table className="w-full text-xs border border-slate-700">
                                <tbody>
                                  {element.table.rows.map((row, rowIdx) => (
                                    <tr key={rowIdx}>
                                      {row.cells.map((cell, cellIdx) => (
                                        <td
                                          key={cellIdx}
                                          className="border border-slate-700 p-2"
                                        >
                                          {cell.text}
                                        </td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                        <div className="grid grid-cols-2 gap-3 text-xs">
                          <div>
                            <span className="text-slate-400">ID:</span>
                            <p className="text-slate-200 mt-1">{element.id}</p>
                          </div>
                          <div>
                            <span className="text-slate-400">Reading Order:</span>
                            <p className="text-slate-200 mt-1">{element.readingOrder}</p>
                          </div>
                          {element.font && (
                            <>
                              <div>
                                <span className="text-slate-400">Font:</span>
                                <p className="text-slate-200 mt-1">{element.font.name}</p>
                              </div>
                              <div>
                                <span className="text-slate-400">Font Size:</span>
                                <p className="text-slate-200 mt-1">{element.font.size}px</p>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                ))
              ) : (
                <p className="text-slate-400 text-center py-8">No elements extracted</p>
              )}
            </Accordion>
          </ScrollArea>
        </TabsContent>

        <TabsContent value="metadata" className="mt-4" data-testid="metadata-content">
          <ScrollArea className="h-[500px]">
            <div className="space-y-3">
              {metadata && Object.entries(metadata).map(([key, value]) => (
                <div
                  key={key}
                  className="p-4 bg-slate-900/30 border border-slate-700 rounded-lg"
                  data-testid={`metadata-${key}`}
                >
                  <span className="text-xs text-slate-400 uppercase tracking-wide">{key}</span>
                  <p className="text-sm mt-1 break-words">{value || "N/A"}</p>
                </div>
              ))}
            </div>
          </ScrollArea>
        </TabsContent>

        <TabsContent value="json" className="mt-4" data-testid="json-content">
          <ScrollArea className="h-[500px]">
            <pre className="text-xs bg-slate-900/50 p-4 rounded-lg overflow-x-auto">
              <code>{JSON.stringify(result, null, 2)}</code>
            </pre>
          </ScrollArea>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default ExtractionResult;