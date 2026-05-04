"use client";

import { SmartInvoice } from "./types";
import { formatCAD, formatWeight } from "./settlement-engine";

/**
 * Generates a PDF receipt for the Smart Invoice.
 * Uses jsPDF (client-side only – must be called in browser context).
 */
export async function generateInvoicePDF(invoice: SmartInvoice): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "letter" });

  const primaryColor: [number, number, number] = [0, 86, 179]; // blue
  const darkGrey: [number, number, number] = [50, 50, 50];
  const lightGrey: [number, number, number] = [240, 240, 240];

  // ── Header ────────────────────────────────────────────────────────────────
  doc.setFillColor(...primaryColor);
  doc.rect(0, 0, 216, 30, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.setFont("helvetica", "bold");
  doc.text("HalifaxFish Platform", 14, 12);

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text("Halifax Fishing Marketplace – Digital Settlement Receipt", 14, 20);
  doc.text("halifaxfish.ca  |  support@halifaxfish.ca", 14, 26);

  // Invoice badge
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(140, 6, 62, 18, 3, 3, "F");
  doc.setTextColor(...primaryColor);
  doc.setFontSize(8);
  doc.setFont("helvetica", "bold");
  doc.text("SMART INVOICE", 171, 12, { align: "center" });
  doc.setFontSize(9);
  doc.text(invoice.invoiceNumber, 171, 19, { align: "center" });

  // ── Invoice Metadata ──────────────────────────────────────────────────────
  let y = 38;
  doc.setTextColor(...darkGrey);
  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.text(`Generated: ${new Date(invoice.generatedAt).toLocaleString("en-CA", { timeZone: "America/Halifax" })} ADT`, 14, y);
  doc.text(`Payment Status: ${invoice.paymentStatus.toUpperCase().replace("_", " ")}`, 130, y);

  if (invoice.isExportReady) {
    y += 5;
    doc.setFillColor(255, 200, 0);
    doc.roundedRect(14, y, 30, 5, 1, 1, "F");
    doc.setTextColor(80, 60, 0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.text("EXPORT READY", 29, y + 3.5, { align: "center" });
    doc.setTextColor(...darkGrey);
    doc.setFont("helvetica", "normal");
  }

  // ── Party Info ────────────────────────────────────────────────────────────
  y += 10;
  doc.setFillColor(...lightGrey);
  doc.rect(14, y, 88, 38, "F");
  doc.rect(112, y, 88, 38, "F");

  doc.setFontSize(8);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...primaryColor);
  doc.text("SELLER (FISHERMAN)", 18, y + 6);
  doc.text("BUYER", 116, y + 6);

  doc.setTextColor(...darkGrey);
  doc.setFont("helvetica", "normal");
  const f = invoice.catchRecord.fisherman;
  const b = invoice.buyer;

  const sellerLines = [
    f.name,
    `License: ${f.licenseNumber}`,
    `Vessel: ${f.vesselName} (${f.vesselId})`,
    f.phone ?? "",
    f.email ?? "",
  ].filter(Boolean);

  const buyerLines = [
    b.companyName ? `${b.name} / ${b.companyName}` : b.name,
    `License: ${b.licenseNumber}`,
    b.isInternationalExporter ? "International Exporter: YES" : "Domestic Buyer",
    b.phone ?? "",
    b.email ?? "",
  ].filter(Boolean);

  sellerLines.forEach((line, i) => doc.text(line, 18, y + 12 + i * 5));
  buyerLines.forEach((line, i) => doc.text(line, 116, y + 12 + i * 5));

  // ── Catch Details ─────────────────────────────────────────────────────────
  y += 46;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...primaryColor);
  doc.text("CATCH DETAILS", 14, y);

  y += 3;
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [["Catch ID", "Species", "Grade", "Landing Date", "Est. Weight", "Final Weight", "Δ Weight"]],
    body: [
      [
        invoice.catchRecord.catchId,
        invoice.catchRecord.speciesLabel,
        invoice.catchRecord.grade,
        new Date(invoice.catchRecord.landingDate).toLocaleDateString("en-CA"),
        formatWeight(invoice.estimatedWeightKg),
        formatWeight(invoice.finalVerifiedWeightKg),
        `${invoice.weightDifferenceKg >= 0 ? "+" : ""}${formatWeight(invoice.weightDifferenceKg)}`,
      ],
    ],
    styles: { fontSize: 8, cellPadding: 3 },
    headStyles: { fillColor: primaryColor, textColor: [255, 255, 255], fontStyle: "bold" },
    alternateRowStyles: { fillColor: lightGrey },
  });

  // ── Price Breakdown ───────────────────────────────────────────────────────
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...primaryColor);
  doc.text("PRICE BREAKDOWN", 14, y);

  const priceRows: [string, string, string, string][] = [
    [
      "Catch Purchase",
      formatWeight(invoice.finalVerifiedWeightKg),
      `${formatCAD(invoice.winningBidPricePerKg)}/kg`,
      formatCAD(invoice.grossPayout),
    ],
    ...invoice.fees.map(
      (f): [string, string, string, string] => [
        f.description,
        "",
        f.rate > 0 ? `${(f.rate * 100).toFixed(1)}%` : "fixed",
        `(${formatCAD(f.amount)})`,
      ]
    ),
    ...invoice.taxes.map(
      (t): [string, string, string, string] => [
        t.type === "zero_rated" ? "HST (Zero-Rated)" : `${t.type} ${(t.rate * 100).toFixed(0)}%`,
        t.note ?? "",
        "",
        t.amount > 0 ? formatCAD(t.amount) : "Nil",
      ]
    ),
  ];

  y += 3;
  autoTable(doc, {
    startY: y,
    margin: { left: 14, right: 14 },
    head: [["Item", "Quantity / Note", "Rate", "Amount (CAD)"]],
    body: priceRows,
    styles: { fontSize: 8, cellPadding: 3 },
    headStyles: { fillColor: primaryColor, textColor: [255, 255, 255], fontStyle: "bold" },
    alternateRowStyles: { fillColor: lightGrey },
    columnStyles: { 3: { halign: "right" } },
  });

  // ── Summary Totals ────────────────────────────────────────────────────────
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;
  const summaryRows = [
    ["Gross Payout (before deductions)", formatCAD(invoice.grossPayout)],
    ["Total Fees & Deductions", `(${formatCAD(invoice.totalFees)})`],
    ["Net Payout to Fisherman", formatCAD(invoice.netPayoutToFisherman)],
    ["Tax", invoice.totalTax > 0 ? formatCAD(invoice.totalTax) : "Nil"],
    ["TOTAL DUE FROM BUYER", formatCAD(invoice.totalDueFromBuyer)],
  ];

  autoTable(doc, {
    startY: y,
    margin: { left: 80, right: 14 },
    body: summaryRows,
    styles: { fontSize: 9, cellPadding: 3 },
    columnStyles: {
      0: { fontStyle: "bold", fillColor: lightGrey },
      1: { halign: "right" },
    },
    didParseCell(data) {
      if (data.row.index === summaryRows.length - 1) {
        data.cell.styles.fillColor = primaryColor;
        data.cell.styles.textColor = [255, 255, 255];
        data.cell.styles.fontStyle = "bold";
        data.cell.styles.fontSize = 10;
      }
    },
  });

  // ── Export Documentation ──────────────────────────────────────────────────
  if (invoice.exportDocumentationRequired && invoice.exportDocumentationRequired.length > 0) {
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(180, 100, 0);
    doc.text("EXPORT DOCUMENTATION REQUIRED", 14, y);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...darkGrey);
    doc.setFontSize(8);
    invoice.exportDocumentationRequired.forEach((item, i) => {
      doc.text(`• ${item}`, 18, y + 6 + i * 5);
    });
  }

  // ── Payment Method ────────────────────────────────────────────────────────
  if (invoice.selectedPaymentMethod) {
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable?.finalY ?? y + 30;
    y += 8;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(...primaryColor);
    doc.text("PAYMENT METHOD", 14, y);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...darkGrey);
    doc.setFontSize(8);
    const methodLabels: Record<string, string> = {
      interac: "Interac e-Transfer",
      stripe: "Stripe Connect Direct Deposit",
      escrow: "Platform Escrow (held until QR confirmed)",
      credit_ledger: `Credit Ledger – due by ${invoice.creditDueDate ?? "weekly payout"}`,
    };
    doc.text(methodLabels[invoice.selectedPaymentMethod] ?? invoice.selectedPaymentMethod, 14, y + 6);
    if (invoice.paymentReference) {
      doc.text(`Reference: ${invoice.paymentReference}`, 14, y + 11);
    }
  }

  // ── Footer ────────────────────────────────────────────────────────────────
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setFillColor(...lightGrey);
  doc.rect(0, pageHeight - 14, 216, 14, "F");
  doc.setTextColor(100, 100, 100);
  doc.setFontSize(7);
  doc.setFont("helvetica", "italic");
  doc.text(
    "This document is auto-generated by HalifaxFish Platform. All amounts in Canadian Dollars (CAD). This is not a tax invoice unless HST is shown.",
    14,
    pageHeight - 8
  );
  doc.text(`Invoice: ${invoice.invoiceNumber}  |  Catch: ${invoice.catchRecord.catchId}`, 160, pageHeight - 8, { align: "right" });

  return doc.output("blob");
}

export function downloadPDF(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
