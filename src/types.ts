export type UserRole = 'student' | 'admin';
export type UserStatus = 'pending' | 'active';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  status: UserStatus;
  classId?: string;
}

export interface ClassInfo {
  id: string;
  name: string;
  teacherName: string;
  schedule: { day: string; time: string }[];
}

export interface ScheduleSession {
  id: string;
  classId: string;
  date: string;
  time: string;
  startTime: string;
  endTime: string;
  subject: string;
  topic?: string;
  homework?: string;
  attachments?: string[];
}

export interface NotificationItem {
  id: string;
  title: string;
  content: string;
  type: 'important' | 'normal' | 'warning' | 'info' | 'success';
  date: string;
  createdAt: string;
  targetUserId?: string;
  classId?: string; // Target specific class
}

export interface TuitionRecord {
  id: string;
  studentId: string;
  week: number;
  year: number;
  amount: number;
  status: 'unpaid' | 'pending' | 'paid';
  paidAt?: string;
  evidenceUrl?: string;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  scheduleId?: string;
  date: string;
  status: 'present' | 'absent' | 'late';
  reason?: string;
}

export interface GradeRecord {
  id: string;
  studentId: string;
  subject: string;
  type: '15p' | '1tiet' | 'thi';
  score: number;
  date: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  receiverId: string;
  content: string;
  createdAt: string;
  type: 'text' | 'file' | 'image';
}
