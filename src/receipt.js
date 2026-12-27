import { jsPDF } from "jspdf";
import { COLLEGE, HOSTEL } from "./data";

export function buildReceiptMeta(fee, studentInfo = {}) {
  const idNum = Number(fee.id) || 1;
  const txBase = 636120400000 + idNum * 13791;
  return {
    receiptNo: (fee.receiptNo || `HC-RCPT-${String(idNum).padStart(4, "0")}`).replace("HC-DEMO-", "HC-RCPT-"),
    txId: fee.txId || `UPI${txBase}`,
    utr: fee.utr || String(txBase),
    paidOn:
      fee.paidOn ||
      new Date().toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
        timeZone: "Asia/Kolkata",
      }) + " IST",
    method: String(fee.method || "UPI · GPay").replace(/\s*\(Demo\)/gi, ""),
    bank: fee.bank || "State Bank of India •••• 4821",
    upiTo: "hostelconnect@mmmut.ac.in",
    upiFrom: `${String(fee.student || "student")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")}@okicici`,
    roll: studentInfo.roll || "—",
    branch: studentInfo.branch || "—",
    room: studentInfo.room || "—",
    mobile: studentInfo.mobile || "—",
  };
}

// Draw a crisp vector Indian Rupee symbol (₹) so Helvetica PDFs never garble it
function drawRupeeSymbol(doc, x, y, size, color = [32, 33, 36]) {
  const s = size;
  doc.setDrawColor(...color);
  doc.setLineWidth(s * 0.11);
  doc.setLineCap("round");
  doc.setLineJoin("round");
  // Top two horizontal bars
  doc.line(x, y - s * 0.72, x + s * 0.56, y - s * 0.72);
  doc.line(x, y - s * 0.5, x + s * 0.56, y - s * 0.5);
  // Curved bowl and diagonal leg
  doc.line(x + s * 0.08, y - s * 0.72, x + s * 0.24, y - s * 0.72);
  doc.lines(
    [
      [s * 0.18, 0.04 * s],
      [s * 0.12, s * 0.12],
      [0, s * 0.18],
      [-s * 0.12, s * 0.11],
      [-s * 0.34, s * 0.04],
      [s * 0.38, s * 0.42],
    ],
    x + s * 0.14,
    y - s * 0.72,
  );
}

export function downloadGPayReceiptPDF(fee, studentInfo = {}) {
  const meta = buildReceiptMeta(fee, studentInfo);
  const amountNum = Number(fee.amount) || 0;
  const amountStr = amountNum.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageW = doc.internal.pageSize.getWidth(); // 210
  const pageH = doc.internal.pageSize.getHeight(); // 297

  // Soft outer backdrop like exported GPay receipt sheet
  doc.setFillColor(244, 246, 250);
  doc.rect(0, 0, pageW, pageH, "F");

  // Main white rounded receipt card
  const cardX = 24;
  const cardY = 18;
  const cardW = pageW - 48; // 162
  const cardH = 258;

  // Soft subtle shadow layer
  doc.setFillColor(225, 229, 238);
  doc.roundedRect(cardX + 1.2, cardY + 1.5, cardW, cardH, 6, 6, "F");

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(218, 220, 224);
  doc.setLineWidth(0.35);
  doc.roundedRect(cardX, cardY, cardW, cardH, 6, 6, "FD");

  // Top 4-color Google-style accent stripe
  const stripeW = (cardW - 8) / 4;
  const stripeY = cardY + 0.5;
  doc.setFillColor(66, 133, 244); // Blue
  doc.rect(cardX + 4, stripeY, stripeW, 2.2, "F");
  doc.setFillColor(234, 67, 53); // Red
  doc.rect(cardX + 4 + stripeW, stripeY, stripeW, 2.2, "F");
  doc.setFillColor(251, 188, 5); // Yellow
  doc.rect(cardX + 4 + stripeW * 2, stripeY, stripeW, 2.2, "F");
  doc.setFillColor(52, 168, 83); // Green
  doc.rect(cardX + 4 + stripeW * 3, stripeY, stripeW, 2.2, "F");

  // Brand header
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(60, 64, 67);
  doc.text("Hostel Connect Pay", cardX + 12, cardY + 16);

  doc.setFillColor(232, 240, 254);
  doc.roundedRect(cardX + cardW - 56, cardY + 9.5, 44, 8, 4, 4, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(26, 115, 232);
  doc.text("Fee Receipt", cardX + cardW - 34, cardY + 14.8, {
    align: "center",
  });

  // Receiver avatar + Green Checkmark badge centered
  const cx = pageW / 2;
  const badgeY = cardY + 40;

  // Soft outer halo ring
  doc.setFillColor(230, 244, 234);
  doc.circle(cx, badgeY, 15, "F");
  // Main GPay emerald green circle
  doc.setFillColor(30, 142, 62);
  doc.circle(cx, badgeY, 11.2, "F");
  // Crisp white checkmark
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(1.65);
  doc.setLineCap("round");
  doc.setLineJoin("round");
  doc.line(cx - 4.8, badgeY + 0.2, cx - 1.2, badgeY + 3.8);
  doc.line(cx - 1.2, badgeY + 3.8, cx + 5.2, badgeY - 3.6);

  // Paid To label
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(95, 99, 104);
  doc.text(`Paid to ${HOSTEL} (${COLLEGE})`, cx, badgeY + 23, {
    align: "center",
  });

  // Huge bold amount with vector ₹ symbol
  doc.setFont("helvetica", "bold");
  doc.setFontSize(30);
  doc.setTextColor(32, 33, 36);
  const amtWidth = doc.getTextWidth(amountStr);
  const symWidth = 7.5;
  const totalAmtW = symWidth + amtWidth;
  const startX = cx - totalAmtW / 2;
  drawRupeeSymbol(doc, startX, badgeY + 39, 9.2, [32, 33, 36]);
  doc.text(amountStr, startX + symWidth, badgeY + 39.5);

  // Fee head caption
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(95, 99, 104);
  doc.text(String(fee.head || "Hostel Fee"), cx, badgeY + 48, {
    align: "center",
  });

  // Completed pill badge
  const pillW = 68;
  doc.setFillColor(230, 244, 234);
  doc.roundedRect(cx - pillW / 2, badgeY + 54, pillW, 9, 4.5, 4.5, "F");
  doc.setFillColor(30, 142, 62);
  doc.circle(cx - pillW / 2 + 6, badgeY + 58.5, 1.8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(19, 115, 51);
  doc.text("Recorded · Pending Check", cx + 2.5, badgeY + 59.8, {
    align: "center",
  });

  // Date & time under pill
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(95, 99, 104);
  doc.text(meta.paidOn, cx, badgeY + 70, { align: "center" });

  // Horizontal divider
  const divY = badgeY + 77;
  doc.setDrawColor(232, 234, 237);
  doc.setLineWidth(0.45);
  doc.line(cardX + 12, divY, cardX + cardW - 12, divY);

  // Transaction Details Card inside
  const boxX = cardX + 12;
  const boxY = divY + 8;
  const boxW = cardW - 24;
  const boxH = 104;
  doc.setFillColor(250, 251, 253);
  doc.setDrawColor(218, 220, 224);
  doc.setLineWidth(0.35);
  doc.roundedRect(boxX, boxY, boxW, boxH, 4, 4, "FD");

  // Mini bank row header inside card
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(32, 33, 36);
  doc.text("Transaction details", boxX + 8, boxY + 11);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(26, 115, 232);
  doc.text(meta.receiptNo, boxX + boxW - 8, boxY + 11, { align: "right" });

  doc.setDrawColor(226, 229, 233);
  doc.line(boxX + 8, boxY + 15.5, boxX + boxW - 8, boxY + 15.5);

  const detailRows = [
    ["UPI transaction ID", meta.txId],
    ["UTR / Reference no.", meta.utr],
    ["To: " + HOSTEL, meta.upiTo],
    ["From: " + (fee.student || "Student"), meta.upiFrom],
    ["Debited bank", meta.bank],
    ["Payment method", meta.method],
    [
      "Student info",
      `${meta.roll}  ·  ${meta.branch}  ·  Room ${meta.room}`,
    ],
    ["Due date", fee.due || "—"],
    ["Phone", meta.mobile],
  ];

  let ry = boxY + 24;
  detailRows.forEach(([label, val], i) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.8);
    doc.setTextColor(95, 99, 104);
    doc.text(String(label), boxX + 8, ry);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(32, 33, 36);
    doc.text(String(val), boxX + boxW - 8, ry, { align: "right" });

    if (i < detailRows.length - 1) {
      doc.setDrawColor(238, 240, 243);
      doc.setLineWidth(0.2);
      doc.line(boxX + 8, ry + 3.2, boxX + boxW - 8, ry + 3.2);
    }
    ry += 8.6;
  });

  // Security / Verified strip
  const secY = boxY + boxH + 10;
  doc.setFillColor(241, 248, 255);
  doc.setDrawColor(208, 226, 255);
  doc.roundedRect(boxX, secY, boxW, 12, 3, 3, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(26, 115, 232);
  doc.text("UPI  ·  BHIM  ·  Hostel Connect Portal", cx, secY + 7.5, {
    align: "center",
  });

  // Verification notice at bottom of card
  const discY = secY + 18;
  doc.setFillColor(254, 247, 224);
  doc.setDrawColor(249, 212, 118);
  doc.roundedRect(boxX, discY, boxW, 16, 3, 3, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(176, 96, 0);
  doc.text("PORTAL PAYMENT RECORD", cx, discY + 6.5, {
    align: "center",
  });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.6);
  doc.setTextColor(138, 86, 10);
  doc.text(
    "This receipt reflects portal entry status and is subject to accounts office verification.",
    cx,
    discY + 11.8,
    { align: "center" },
  );

  // Subtle footer line
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(154, 160, 166);
  doc.text(
    `Generated by Hostel Connect  ·  ${COLLEGE}  ·  ${meta.receiptNo}`,
    cx,
    pageH - 12,
    { align: "center" },
  );

  const safeName = String(fee.student || "student").replace(/[^a-z0-9]/gi, "_");
  doc.save(`Fee_Receipt_${safeName}_${meta.receiptNo}.pdf`);
}

