import PDFDocument from 'pdfkit';
import { paiseToRupeesString } from '../utils/calculateTotals.js';
import { PURCHASE_ORDER_STATUS } from '../utils/constants.js';

function formatMoney(paise, currency = 'INR') {
  const numStr = paiseToRupeesString(Number(paise || 0));
  const [whole, frac] = numStr.split('.');
  const formattedWhole = Number(whole).toLocaleString('en-IN');
  return `${currency} ${formattedWhole}.${frac}`;
}

function formatDate(date) {
  if (!date) return 'N/A';
  return new Date(date).toISOString().slice(0, 10);
}

function drawAddressBlock(doc, title, addr, x, y, width) {
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#1f2937').text(title, x, y, { width });
  let cy = y + 14;
  doc.font('Helvetica').fontSize(8.5).fillColor('#374151');
  if (addr?.recipientName) {
    doc.text(addr.recipientName, x, cy, { width });
    cy = doc.y + 1;
  }
  if (addr?.line1) {
    doc.text(addr.line1, x, cy, { width });
    cy = doc.y + 1;
  }
  if (addr?.line2) {
    doc.text(addr.line2, x, cy, { width });
    cy = doc.y + 1;
  }
  const cityLine = [addr?.city, addr?.state, addr?.postalCode].filter(Boolean).join(', ');
  if (cityLine) {
    doc.text(cityLine, x, cy, { width });
    cy = doc.y + 1;
  }
  if (addr?.country) {
    doc.text(addr.country, x, cy, { width });
    cy = doc.y + 1;
  }
  if (addr?.gstin) {
    doc.text(`GSTIN: ${addr.gstin}`, x, cy, { width });
    cy = doc.y + 1;
  }
  return cy;
}

function drawTableHeader(doc, y, startX) {
  doc.rect(startX, y, 515, 22).fill('#1e3a5f');
  doc.font('Helvetica-Bold').fontSize(8).fillColor('#ffffff');
  doc.text('#', startX + 6, y + 7, { width: 20 });
  doc.text('Item / SKU', startX + 26, y + 7, { width: 175 });
  doc.text('Qty', startX + 204, y + 7, { width: 42, align: 'right' });
  doc.text('Unit Price', startX + 250, y + 7, { width: 70, align: 'right' });
  doc.text('Discount', startX + 324, y + 7, { width: 58, align: 'right' });
  doc.text('GST %', startX + 386, y + 7, { width: 42, align: 'right' });
  doc.text('Line Total', startX + 432, y + 7, { width: 77, align: 'right' });
  return y + 22;
}

/**
 * Generates a professional downloadable Purchase Order PDF buffer from stored historical snapshots.
 * Never fetches external resources and never fabricates signatures or approvals.
 */
export function generatePurchaseOrderPdfBuffer(po) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 40,
      bufferPages: true,
      info: {
        Title: `Purchase Order ${po.orderNumber}`,
        Author: process.env.ORGANIZATION_NAME || 'Smart Procurement System',
      },
    });

    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const startX = 40;
    const contentWidth = 515;
    const orgName = process.env.ORGANIZATION_NAME || 'Smart Procurement Enterprise';
    const orgContact = process.env.ORGANIZATION_CONTACT || 'procurement@smartprocure.local';

    // Header banner
    doc.font('Helvetica-Bold').fontSize(18).fillColor('#0f172a').text(orgName, startX, 40, { width: 285 });
    doc.font('Helvetica').fontSize(9).fillColor('#4b5563').text(orgContact, startX, doc.y + 2, { width: 285 });
    const orgBottom = doc.y;

    doc.font('Helvetica-Bold').fontSize(16).fillColor('#1e3a5f').text('PURCHASE ORDER', startX + 300, 40, {
      width: 215,
      align: 'right',
    });
    doc.font('Helvetica').fontSize(9).fillColor('#374151');
    doc.text(`PO Number: ${po.orderNumber}`, startX + 300, 62, { width: 215, align: 'right' });
    doc.text(`Date: ${formatDate(po.createdAt)}`, startX + 300, 75, { width: 215, align: 'right' });
    doc.text(`Status: ${String(po.status || '').toUpperCase().replace(/_/g, ' ')}`, startX + 300, 88, {
      width: 215,
      align: 'right',
    });

    let y = Math.max(110, orgBottom + 10);

    // Prominent DRAFT banner when unapproved draft
    if (po.status === PURCHASE_ORDER_STATUS.DRAFT) {
      doc.rect(startX, y, contentWidth, 24).fill('#fef3c7');
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#92400e').text(
        'DRAFT — NOT APPROVED FOR FULFILLMENT',
        startX,
        y + 7,
        { width: contentWidth, align: 'center' }
      );
      y += 32;
    }

    // Divider
    doc.moveTo(startX, y).lineTo(startX + contentWidth, y).strokeColor('#cbd5e1').lineWidth(1).stroke();
    y += 14;

    // Supplier snapshot & order metadata
    const sup = po.supplierSnapshot || {};
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#1f2937').text('SUPPLIER', startX, y);
    doc.font('Helvetica').fontSize(8.5).fillColor('#374151');
    doc.text(sup.companyName || po.supplier?.companyName || 'N/A', startX, y + 14, { width: 245 });
    if (sup.supplierCode) doc.text(`Code: ${sup.supplierCode}`, startX, doc.y + 1, { width: 245 });
    if (sup.email) doc.text(`Email: ${sup.email}`, startX, doc.y + 1, { width: 245 });
    if (sup.gstin) doc.text(`GSTIN: ${sup.gstin}`, startX, doc.y + 1, { width: 245 });
    const leftEndY = doc.y;

    doc.font('Helvetica-Bold').fontSize(9).fillColor('#1f2937').text('ORDER TERMS', startX + 270, y);
    doc.font('Helvetica').fontSize(8.5).fillColor('#374151');
    doc.text(`Expected Delivery: ${formatDate(po.expectedDeliveryDate)}`, startX + 270, y + 14);
    doc.text(`Payment Terms: ${String(po.paymentTerms || 'net_30').toUpperCase().replace(/_/g, ' ')}`, startX + 270, doc.y + 1);
    doc.text(`Currency: ${po.currency || 'INR'}`, startX + 270, doc.y + 1);
    if (po.approvedAt && po.approvedBy?.name) {
      doc.text(`Approved By: ${po.approvedBy.name} (${formatDate(po.approvedAt)})`, startX + 270, doc.y + 1);
    } else {
      doc.text('Approval: Pending / Not Recorded', startX + 270, doc.y + 1);
    }
    y = Math.max(leftEndY, doc.y) + 16;

    // Billing & Delivery address snapshots
    const billEndY = drawAddressBlock(doc, 'BILLING ADDRESS', po.billingAddressSnapshot, startX, y, 245);
    const delivEndY = drawAddressBlock(doc, 'DELIVERY ADDRESS', po.deliveryAddressSnapshot, startX + 270, y, 245);
    y = Math.max(billEndY, delivEndY) + 18;

    // Items table (multi-page aware)
    y = drawTableHeader(doc, y, startX);
    const items = po.items || [];

    items.forEach((item, index) => {
      const label = item.skuSnapshot
        ? `${item.nameSnapshot} (${item.skuSnapshot})`
        : item.nameSnapshot;
      doc.font('Helvetica').fontSize(8);
      const rowHeight = Math.max(
        doc.heightOfString(`${item.quantity} ${item.unitOfMeasurement || ''}`, { width: 42 }) + 10,
        doc.heightOfString(formatMoney(item.discountPaise, po.currency), { width: 58 }) + 10,
        doc.heightOfString(formatMoney(item.unitPricePaise, po.currency), { width: 70 }) + 10,
        doc.heightOfString(formatMoney(item.lineTotalPaise, po.currency), { width: 77 }) + 10,
        22,
        doc.heightOfString(label, { width: 175, fontSize: 8 }) + 10
      );

      if (y + rowHeight > 740) {
        doc.addPage();
        y = drawTableHeader(doc, 40, startX);
      }

      if (index % 2 === 1) {
        doc.rect(startX, y, contentWidth, rowHeight).fill('#f8fafc');
      }

      doc.font('Helvetica').fontSize(8).fillColor('#1f2937');
      doc.text(String(index + 1), startX + 6, y + 6, { width: 20 });
      doc.text(label, startX + 26, y + 6, { width: 175 });
      doc.text(`${item.quantity} ${item.unitOfMeasurement || ''}`.trim(), startX + 204, y + 6, {
        width: 42,
        align: 'right',
      });
      doc.text(formatMoney(item.unitPricePaise, po.currency), startX + 250, y + 6, {
        width: 70,
        align: 'right',
      });
      doc.text(formatMoney(item.discountPaise || 0, po.currency), startX + 324, y + 6, {
        width: 58,
        align: 'right',
      });
      doc.text(`${item.gstRate ?? 0}%`, startX + 386, y + 6, { width: 42, align: 'right' });
      doc.text(formatMoney(item.lineTotalPaise, po.currency), startX + 432, y + 6, {
        width: 77,
        align: 'right',
      });

      y += rowHeight;
      doc.moveTo(startX, y).lineTo(startX + contentWidth, y).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
    });

    // Totals summary block
    if (y + 110 > 750) {
      doc.addPage();
      y = 40;
    }
    y += 14;
    const labelX = startX + 260;
    const valueX = startX + 365;
    const writeTotalRow = (label, value, bold = false) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 10 : 8.5).fillColor(bold ? '#0f172a' : '#374151');
      doc.text(label, labelX, y, { width: 100, align: 'right' });
      doc.text(value, valueX, y, { width: 150, align: 'right' });
      y += bold ? 18 : 14;
    };

    writeTotalRow('Subtotal (Taxable):', formatMoney(po.subtotalPaise, po.currency));
    if (po.discountTotalPaise > 0) {
      writeTotalRow('Total Discounts:', formatMoney(po.discountTotalPaise, po.currency));
    }
    writeTotalRow('Tax Total (GST):', formatMoney(po.taxTotalPaise, po.currency));
    writeTotalRow('Shipping Charges:', formatMoney(po.shippingChargesPaise || 0, po.currency));
    doc.moveTo(labelX, y).lineTo(startX + contentWidth, y).strokeColor('#1e3a5f').lineWidth(1).stroke();
    y += 6;
    writeTotalRow('Grand Total:', formatMoney(po.grandTotalPaise, po.currency), true);

    if (po.notes) {
      y += 10;
      if (y + 50 > 750) {
        doc.addPage();
        y = 40;
      }
      doc.font('Helvetica-Bold').fontSize(9).fillColor('#1f2937').text('DELIVERY INSTRUCTIONS / NOTES', startX, y);
      doc.font('Helvetica').fontSize(8.5).fillColor('#374151').text(po.notes, startX, y + 13, { width: contentWidth });
    }

    // Page footers
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      doc.font('Helvetica').fontSize(7.5).fillColor('#6b7280').text(
        `System-generated document (${po.orderNumber}) — Page ${i + 1} of ${range.count}`,
        startX,
        785,
        { width: contentWidth, align: 'center' }
      );
    }

    doc.end();
  });
}
