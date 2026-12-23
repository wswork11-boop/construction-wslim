export function deriveClientCode(name: string, explicitCode?: string | null): string {
  if (explicitCode && explicitCode.trim()) {
    return explicitCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 10);
  }
  const cleanWords = name
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, '')
    .split(/\s+/)
    .filter((w) => w && !['SDN', 'BHD', 'BERHAD', 'SYARIKAT', 'CORP', 'INC', 'LTD'].includes(w));

  if (cleanWords.length === 0) {
    return 'CLI';
  }
  if (cleanWords.length === 1) {
    const word = cleanWords[0];
    // e.g. ACME -> ACM (first 3 letters, or consonant-heavy if 4+ letters)
    return word.slice(0, 3).padEnd(3, 'X');
  }
  return cleanWords
    .map((w) => w[0])
    .join('')
    .slice(0, 4);
}

export const PROJECT_CODE_REGEX = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;

export function normalizeProjectCode(code: string): string {
  return code.trim().toUpperCase();
}

export function formatProjectCode(
  rawSeqNumber: string,
  companyCode?: string | null,
): string {
  // Converts e.g. CB-P-2026-0001 (or P-2026-0001) -> CB-P26-001 (or P26-001)
  const match = /^(?:([A-Z0-9]+)-)?P-(\d{4})-(\d+)$/.exec(rawSeqNumber);
  if (match) {
    const co = companyCode?.trim().toUpperCase() || match[1];
    const yy = match[2].slice(-2);
    const seq3 = String(Number(match[3])).padStart(3, '0');
    return co ? `${co}-P${yy}-${seq3}` : `P${yy}-${seq3}`;
  }
  return rawSeqNumber;
}

export function cleanProjectCodeToken(projectCode: string): string {
  return projectCode.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function formatQuotationBaseNumber(
  seqNumber: string,
  clientCode: string,
  companyCode?: string | null,
): string {
  // Converts e.g. QT-2026-0014 (or CB-QT-2026-0014) + ACM -> CB-QT-26-014-ACM
  const match = /^(?:([A-Z0-9]+)-)?QT-(\d{4})-(\d+)$/.exec(seqNumber);
  if (match) {
    const co = companyCode?.trim().toUpperCase() || match[1];
    const yy = match[2].slice(-2);
    const seq3 = String(Number(match[3])).padStart(3, '0');
    return co ? `${co}-QT-${yy}-${seq3}-${clientCode}` : `QT-${yy}-${seq3}-${clientCode}`;
  }
  return seqNumber;
}

export function formatQuotationRevisionRef(baseNumber: string, revisionNo: number): string {
  // e.g. QT-26-014-ACM + 1 -> QT-26-014-ACM-R1
  const stripped = baseNumber.replace(/-R\d+$/, '');
  return `${stripped}-R${revisionNo}`;
}

export function deriveProjectCodeFromQuotation(quotationNumber: string): string {
  // e.g. CB-QT-26-014-ACM or QT-26-014-ACM-R1 -> P26-014
  const match2 = /^(?:[A-Z0-9]+-)?QT-(\d{2})-(\d{3,4})/i.exec(quotationNumber);
  if (match2) {
    return `P${match2[1]}-${match2[2]}`;
  }
  const match4 = /^(?:[A-Z0-9]+-)?QT-(\d{4})-(\d+)/i.exec(quotationNumber);
  if (match4) {
    const yy = match4[1].slice(-2);
    const seq3 = String(Number(match4[2])).padStart(3, '0');
    return `P${yy}-${seq3}`;
  }
  return `P26-001`;
}

export function formatDailyReportNumber(
  projectCode: string,
  reportDateYmd: string,
  companyCode?: string | null,
): string {
  // e.g. CB + P26-014 + 2026-11-19 -> CB-DR-P26014-20261119
  const projToken = cleanProjectCodeToken(projectCode);
  const dateToken = reportDateYmd.slice(0, 10).replace(/-/g, '');
  const co = companyCode?.trim().toUpperCase();
  return co ? `${co}-DR-${projToken}-${dateToken}` : `DR-${projToken}-${dateToken}`;
}

export function formatProgressReportNumber(
  projectCode: string,
  seqNo: number,
  companyCode?: string | null,
): string {
  // e.g. CB + P26-014 + 1 -> CB-PR-P26014-001
  const projToken = cleanProjectCodeToken(projectCode);
  const co = companyCode?.trim().toUpperCase();
  const seq = String(seqNo).padStart(3, '0');
  return co ? `${co}-PR-${projToken}-${seq}` : `PR-${projToken}-${seq}`;
}

export function formatInspectionReportNumber(
  projectCode: string,
  seqNo: number,
  companyCode?: string | null,
): string {
  // e.g. CB + P26-014 + 5 -> CB-IR-P26014-005
  const projToken = cleanProjectCodeToken(projectCode);
  const co = companyCode?.trim().toUpperCase();
  const seq = String(seqNo).padStart(3, '0');
  return co ? `${co}-IR-${projToken}-${seq}` : `IR-${projToken}-${seq}`;
}

export function formatDilapidationRevisionSuffix(revisionNo: number): string {
  if (!revisionNo || revisionNo <= 0) return '';
  let n = revisionNo;
  let suffix = '';
  while (n > 0) {
    n--;
    suffix = String.fromCharCode(65 + (n % 26)) + suffix;
    n = Math.floor(n / 26);
  }
  return suffix;
}

export function formatDilapidationReportNumber(
  projectCode: string,
  seqNo: number,
  opts?: {
    companyCode?: string | null;
    clientCode?: string | null;
    revisionNo?: number;
  },
): string {
  // Style A: CB-DIL-ACM-P26014-001 (with optional revision A, B, C...)
  const projToken = cleanProjectCodeToken(projectCode);
  const seq = String(seqNo).padStart(3, '0');
  const revSuffix = formatDilapidationRevisionSuffix(opts?.revisionNo ?? 0);
  const parts: string[] = [];
  if (opts?.companyCode?.trim()) {
    parts.push(opts.companyCode.trim().toUpperCase());
  }
  parts.push('DIL');
  if (opts?.clientCode?.trim()) {
    parts.push(opts.clientCode.trim().toUpperCase());
  }
  parts.push(projToken);
  parts.push(`${seq}${revSuffix}`);
  return parts.join('-');
}

export function formatVariationOrderNumbers(
  projectCode: string,
  contractQuoteRef: string | null | undefined,
  clientCode: string,
  voIndex: number,
): { number: string; shortRef: string } {
  const shortRef = `VO-${String(voIndex).padStart(2, '0')}`;
  if (contractQuoteRef) {
    const baseQuote = contractQuoteRef.replace(/-R\d+$/i, '');
    return {
      number: `${baseQuote}-VO${String(voIndex).padStart(2, '0')}`,
      shortRef,
    };
  }
  // Derive from projectCode e.g. P26-014 -> QT-26-014-ACM-VO01
  const pMatch = /^P(\d{2})-(\d{3,4})/i.exec(projectCode);
  if (pMatch) {
    return {
      number: `QT-${pMatch[1]}-${pMatch[2]}-${clientCode}-VO${String(voIndex).padStart(2, '0')}`,
      shortRef,
    };
  }
  return {
    number: `QT-${cleanProjectCodeToken(projectCode)}-${clientCode}-VO${String(voIndex).padStart(2, '0')}`,
    shortRef,
  };
}

export function formatTaxInvoiceNumber(rawSeqNumber: string, companyCode?: string | null): string {
  // Converts INV-2026-0045 (or CB-INV-2026-0045) -> CB-INV-26-0045
  const match = /^(?:([A-Z0-9]+)-)?([A-Z]+)-(\d{4})-(\d+)$/.exec(rawSeqNumber);
  if (match) {
    const co = companyCode?.trim().toUpperCase() || match[1];
    const base = `${match[2]}-${match[3].slice(-2)}-${match[4]}`;
    return co ? `${co}-${base}` : base;
  }
  return rawSeqNumber;
}

export function formatExpenseNumber(rawSeqNumber: string, companyCode?: string | null): string {
  // Converts EXP-2026-0001 (or CB-EXP-2026-0001) -> CB-EXP-26-0001
  const match = /^(?:([A-Z0-9]+)-)?([A-Z]+)-(\d{4})-(\d+)$/.exec(rawSeqNumber);
  if (match) {
    const co = companyCode?.trim().toUpperCase() || match[1];
    const base = `${match[2]}-${match[3].slice(-2)}-${match[4]}`;
    return co ? `${co}-${base}` : base;
  }
  return rawSeqNumber;
}

export function formatPurchaseOrderNumber(rawSeqNumber: string, companyCode?: string | null): string {
  // Converts PO-2026-0001 (or CB-PO-2026-0001) -> CB-PO-26-0001
  const match = /^(?:([A-Z0-9]+)-)?([A-Z]+)-(\d{4})-(\d+)$/.exec(rawSeqNumber);
  if (match) {
    const co = companyCode?.trim().toUpperCase() || match[1];
    const base = `${match[2]}-${match[3].slice(-2)}-${match[4]}`;
    return co ? `${co}-${base}` : base;
  }
  return rawSeqNumber;
}

export function formatEotNumber(
  projectCode: string,
  seqNo: number,
  companyCode?: string | null,
): string {
  const co = companyCode?.trim().toUpperCase();
  const base = `EOT-${projectCode}-${String(seqNo).padStart(3, '0')}`;
  return co ? `${co}-${base}` : base;
}

export function formatSnagNumber(
  projectCode: string,
  seqNo: number,
  companyCode?: string | null,
): string {
  const co = companyCode?.trim().toUpperCase();
  const base = `SNG-${projectCode}-${String(seqNo).padStart(3, '0')}`;
  return co ? `${co}-${base}` : base;
}

export function formatDrawingRevisionLabel(revisionNo: number): string {
  if (!revisionNo || revisionNo <= 0) return 'Rev 0';
  let n = revisionNo;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return `Rev ${letters}`;
}

export function formatRfiNumber(
  projectCode: string,
  seqNo: number,
  companyCode?: string | null,
): string {
  const co = companyCode?.trim().toUpperCase();
  const base = `RFI-${projectCode}-${String(seqNo).padStart(3, '0')}`;
  return co ? `${co}-${base}` : base;
}

export function formatSiteInstructionNumber(
  projectCode: string,
  seqNo: number,
  companyCode?: string | null,
): string {
  const co = companyCode?.trim().toUpperCase();
  const base = `SI-${projectCode}-${String(seqNo).padStart(3, '0')}`;
  return co ? `${co}-${base}` : base;
}

