import { describe, it, expect } from "vitest";
import { fileTypeLabel } from "@/lib/utils";

/** The Study Materials card badge must stay short so it never overflows the
 *  card. The regression that prompted these tests was a .docx material whose
 *  raw MIME subtype (`vnd.openxmlformats-officedocument.wordprocessingml.document`)
 *  was rendered verbatim and blew ~95px past the card's right edge. */
describe("fileTypeLabel", () => {
  it("maps the long .docx MIME subtype to a short DOCX label", () => {
    expect(fileTypeLabel("application/vnd.openxmlformats-officedocument.wordprocessingml.document", "essay.docx")).toBe("DOCX");
  });

  it("maps the long .xlsx and .pptx Office MIME subtypes", () => {
    expect(fileTypeLabel("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "grades.xlsx")).toBe("XLSX");
    expect(fileTypeLabel("application/vnd.openxmlformats-officedocument.presentationml.presentation", "slides.pptx")).toBe("PPTX");
  });

  it("maps common short MIME types directly", () => {
    expect(fileTypeLabel("application/pdf", "paper.pdf")).toBe("PDF");
    expect(fileTypeLabel("image/png", "diagram.png")).toBe("PNG");
    expect(fileTypeLabel("image/jpeg", "photo.JPG")).toBe("JPG");
  });

  it("falls back to the file extension for unknown MIME types", () => {
    expect(fileTypeLabel("application/octet-stream", "notes.md")).toBe("MD");
  });

  it("falls back to FILE when neither MIME nor a short extension is available", () => {
    expect(fileTypeLabel(null, "noext")).toBe("FILE");
    expect(fileTypeLabel(undefined, undefined)).toBe("FILE");
  });

  it("never returns the raw long Office subtype", () => {
    const label = fileTypeLabel("application/vnd.openxmlformats-officedocument.wordprocessingml.document", "x.docx");
    expect(label.length).toBeLessThanOrEqual(5);
  });
});
