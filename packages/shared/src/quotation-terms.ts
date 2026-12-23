export interface QuotationBottomSection {
  key: string;
  title: string;
  content: string;
}

export interface QuotationBottomSectionPreset {
  key: string;
  title: string;
  defaultContent: string;
}

export const QUOTATION_BOTTOM_SECTION_PRESETS: QuotationBottomSectionPreset[] = [
  {
    key: 'scope_of_services',
    title: 'Scope of Professional Services',
    defaultContent: [
      '1. Preliminary condition assessment by experienced Professional Engineer involve:',
      '   a. An assessment of the building physical condition based on visual inspection with unaided eye and non-destructive survey. The purpose of the assessment is primarily to uncover any major dilapidations on the building.',
      '   b. To report area if there is any sign of distress or undue deflection observed.',
      '   c. Photographic record.',
      '2. Field Inspection',
      '   a. Our modus operandi is started with photos of the general conditions and is followed by typical close-up shots. Sufficient number of photographs shall be taken to enable a realistic record of the existing condition.',
      '   b. The field inspection is not intended to record each and every defect encountered, nevertheless the more significant ones will be recorded.',
      '3. Report',
      '   a. Our scope excludes consulting any local or other approving authorities in connection with all the approvals.',
      '   b. The report shall not be used for any purpose that may lead to arbitration and/or litigation.',
      '   c. Photographic record.',
      '   d. Three (3) copies of the report shall be issued within two (2) weeks after completion of field works with Professional Engineer\u2019s endorsement.',
    ].join('\n'),
  },
  {
    key: 'fees_and_payment',
    title: 'Fees and Payment Schedules',
    defaultContent: [
      'Our proposed fee for the scope defined in Section 1 is RM {{TOTAL}}.',
      '',
      'Payment shall be paid in CASH TERM from the date of document submission, failure which may attract a finance charge of 1.5% per month.',
      '',
      'Payment term as follow: -',
      'Upon Draft Report issued : 100% of the fee shall be paid',
    ].join('\n'),
  },
  {
    key: 'abortive_works',
    title: 'Abortive Works',
    defaultContent:
      'If the project is abandoned or suspended for any reasons, the client shall agree to pay for all works completed by us as of the date of abandoned or termination, less any prior progress payments made. Notice of abandonment or termination of project shall be given to us in writing and NO return of deposit shall be made.',
  },
  {
    key: 'remarks',
    title: 'Remarks',
    defaultContent: [
      '1. Any access, lighting, safety induction shall be prepared by clients.',
      '2. Confirmation/ Purchase order/ Work order shall be issued before any commencement of work.',
      '3. Validity of quotation: 30 days',
    ].join('\n'),
  },
];

export function formatMoneyWithCommas(amount: string | number): string {
  const num = Number(amount);
  if (Number.isNaN(num)) return String(amount || '0.00');
  return num.toLocaleString('en-MY', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function buildPresetSection(
  key: string,
  totalAmount?: string,
): QuotationBottomSection | null {
  const preset = QUOTATION_BOTTOM_SECTION_PRESETS.find((p) => p.key === key);
  if (!preset) return null;
  const formattedTotal = formatMoneyWithCommas(totalAmount ?? '0.00');
  return {
    key: preset.key,
    title: preset.title,
    content: preset.defaultContent.replace(/\{\{TOTAL\}\}/g, formattedTotal),
  };
}

export function serializeQuotationTermsSections(
  sections: QuotationBottomSection[],
): string {
  return sections
    .filter((s) => s.title.trim() || s.content.trim())
    .map((s) => `## ${s.title.trim()}\n${s.content.trim()}`)
    .join('\n\n');
}

export function parseQuotationTermsSections(
  rawTerms?: string | null,
): QuotationBottomSection[] {
  if (!rawTerms || !rawTerms.trim()) return [];
  const trimmed = rawTerms.trim();
  if (!/^##\s+/m.test(trimmed)) {
    return [
      {
        key: 'legacy_terms',
        title: 'Terms and conditions',
        content: trimmed,
      },
    ];
  }

  const lines = trimmed.split(/\r?\n/);
  const result: QuotationBottomSection[] = [];
  let currentTitle = '';
  let currentLines: string[] = [];

  const flush = () => {
    if (!currentTitle && currentLines.length === 0) return;
    const title = currentTitle || 'Terms and conditions';
    const matchedPreset = QUOTATION_BOTTOM_SECTION_PRESETS.find(
      (p) => p.title.toLowerCase() === title.replace(/:$/, '').toLowerCase(),
    );
    result.push({
      key: matchedPreset ? matchedPreset.key : `custom_${result.length + 1}`,
      title: title.replace(/:$/, ''),
      content: currentLines.join('\n').trim(),
    });
  };

  for (const line of lines) {
    const headingMatch = /^##\s+(.+?)\s*$/.exec(line);
    if (headingMatch) {
      flush();
      currentTitle = headingMatch[1];
      currentLines = [];
    } else {
      currentLines.push(line);
    }
  }
  flush();

  return result;
}
