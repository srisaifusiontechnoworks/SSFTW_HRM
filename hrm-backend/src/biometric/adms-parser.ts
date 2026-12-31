export interface ParsedAttlogRecord {
  deviceUserPin: string;
  rawTimestamp: string;
  punchTime: Date;
  attState: number | null;
  verifyMode: number | null;
  workCode: string | null;
  rawLine: string;
}

export interface MalformedAttlogRecord {
  lineNumber: number;
  rawLine: string;
  reason: string;
}

export interface AttlogParseResult {
  valid: ParsedAttlogRecord[];
  malformed: MalformedAttlogRecord[];
}

const ZK_TIMESTAMP_REGEX = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/;

export function parseDeviceTimestamp(
  rawTimestamp: string,
  timezoneOffset = '+05:30',
): Date | null {
  const trimmed = rawTimestamp.trim();
  const match = ZK_TIMESTAMP_REGEX.exec(trimmed);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }

  const iso = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}${timezoneOffset}`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  // Verify calendar rollover did not happen (e.g. Feb 30 -> Mar 2)
  const checkUtc = new Date(Date.UTC(year, month - 1, day));
  if (
    checkUtc.getUTCFullYear() !== year ||
    checkUtc.getUTCMonth() !== month - 1 ||
    checkUtc.getUTCDate() !== day
  ) {
    return null;
  }

  return parsed;
}

function parseOptionalInt(value: string | undefined): number | null {
  if (value === undefined || value.trim() === '') {
    return null;
  }
  const num = Number(value.trim());
  return Number.isInteger(num) ? num : null;
}

/**
 * Parses ZKTeco ADMS / TA Push ATTLOG tab-separated lines:
 * PIN\tYYYY-MM-DD HH:mm:ss\tStatus\tVerify\tWorkCode\tReserved1\tReserved2
 */
export function parseAttlogPayload(
  rawBody: string,
  timezoneOffset = '+05:30',
): AttlogParseResult {
  const valid: ParsedAttlogRecord[] = [];
  const malformed: MalformedAttlogRecord[] = [];

  const lines = rawBody.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    if (!rawLine || rawLine.trim() === '') {
      continue;
    }

    const parts = rawLine.split('\t');
    if (parts.length < 2) {
      malformed.push({
        lineNumber: i + 1,
        rawLine,
        reason: 'Expected tab-separated PIN and timestamp',
      });
      continue;
    }

    const deviceUserPin = parts[0].trim();
    const rawTimestamp = parts[1].trim();

    if (!deviceUserPin || !/^[a-zA-Z0-9_-]{1,32}$/.test(deviceUserPin)) {
      malformed.push({
        lineNumber: i + 1,
        rawLine,
        reason: 'Invalid or empty deviceUserPin',
      });
      continue;
    }

    const punchTime = parseDeviceTimestamp(rawTimestamp, timezoneOffset);
    if (!punchTime) {
      malformed.push({
        lineNumber: i + 1,
        rawLine,
        reason: 'Invalid timestamp format',
      });
      continue;
    }

    valid.push({
      deviceUserPin,
      rawTimestamp,
      punchTime,
      attState: parseOptionalInt(parts[2]),
      verifyMode: parseOptionalInt(parts[3]),
      workCode: parts[4] !== undefined && parts[4].trim() !== '' ? parts[4].trim() : null,
      rawLine,
    });
  }

  return { valid, malformed };
}
