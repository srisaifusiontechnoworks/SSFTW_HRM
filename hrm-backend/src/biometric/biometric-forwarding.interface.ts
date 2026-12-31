export const BIOMETRIC_ATTENDANCE_FORWARDER = 'BIOMETRIC_ATTENDANCE_FORWARDER';

export interface BiometricRawPunchEvent {
  id: string;
  serialNumber: string;
  deviceUserPin: string;
  punchTime: Date;
  rawTimestamp: string;
  verifyMode: number | null;
  attState: number | null;
  workCode: string | null;
}

export interface BiometricForwardingResult {
  forwarded: boolean;
  reason?: string;
}

/**
 * Integration boundary for future forwarding of durable BiometricRawPunch
 * records into the Attendance module without coupling to Attendance internals.
 */
export interface BiometricAttendanceForwarder {
  forwardRawPunch(event: BiometricRawPunchEvent): Promise<BiometricForwardingResult>;
}
