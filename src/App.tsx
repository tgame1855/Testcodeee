import React, { useState, useEffect, useMemo } from 'react';
import { 
  auth, db 
} from './firebase';
import { 
  onAuthStateChanged, 
  signInWithPopup, 
  GoogleAuthProvider, 
  signOut,
  User
} from 'firebase/auth';
import { 
  doc, 
  getDoc, 
  setDoc, 
  onSnapshot, 
  collection, 
  query, 
  where, 
  orderBy, 
  addDoc, 
  updateDoc, 
  deleteDoc,
  Timestamp,
  getDocs,
  or,
  and
} from 'firebase/firestore';
import { 
  LayoutDashboard, 
  Calendar, 
  Bell, 
  MessageCircle, 
  CreditCard, 
  CheckSquare, 
  BarChart3, 
  User as UserIcon, 
  Menu, 
  X, 
  LogOut, 
  Send, 
  Plus, 
  CheckCircle2, 
  AlertCircle,
  ChevronRight,
  FileText,
  Image as ImageIcon,
  Users,
  Settings,
  DollarSign,
  ClipboardCheck,
  GraduationCap,
  Trash2,
  Clock,
  ChevronLeft
} from 'lucide-react';
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer,
  BarChart,
  Bar
} from 'recharts';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { motion, AnimatePresence } from 'motion/react';
import { format, startOfWeek, addDays, isSameDay, parseISO } from 'date-fns';
import { 
  UserProfile, 
  ClassInfo, 
  ScheduleSession, 
  NotificationItem, 
  TuitionRecord, 
  AttendanceRecord, 
  GradeRecord, 
  ChatMessage 
} from './types';
import { generateEmailContent } from './services/aiService';
import { sendEmail } from './services/emailService';

// --- Utilities ---
function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const toDateTime = (val: any): Date => {
  if (!val) return new Date();
  if (val && typeof val === 'object' && 'seconds' in val && 'nanoseconds' in val) {
    // Handle Firestore Timestamp object even if not instanceof Timestamp
    return new Date(val.seconds * 1000);
  }
  const d = new Date(val);
  return isNaN(d.getTime()) ? new Date() : d;
};

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string;
    email?: string;
    emailVerified?: boolean;
    isAnonymous?: boolean;
    tenantId?: string | null;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email || undefined,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  // We don't throw here to avoid crashing the whole app, but we log it clearly
}

// --- Components ---

const Card = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className={cn("bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden", className)}>
    {children}
  </div>
);

const Button = ({ 
  children, 
  className, 
  variant = 'primary', 
  onClick, 
  disabled,
  type = 'button'
}: { 
  children: React.ReactNode; 
  className?: string; 
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'outline';
  onClick?: () => void;
  disabled?: boolean;
  type?: 'button' | 'submit';
}) => {
  const variants = {
    primary: "bg-blue-600 text-white hover:bg-blue-700",
    secondary: "bg-slate-100 text-slate-900 hover:bg-slate-200",
    danger: "bg-red-500 text-white hover:bg-red-600",
    ghost: "bg-transparent text-slate-600 hover:bg-slate-100",
    outline: "bg-transparent border border-slate-200 text-slate-700 hover:bg-slate-50"
  };

  return (
    <button 
      type={type}
      onClick={onClick} 
      disabled={disabled}
      className={cn(
        "px-4 py-2 rounded-xl font-medium transition-all active:scale-95 disabled:opacity-50 disabled:active:scale-100",
        variants[variant],
        className
      )}
    >
      {children}
    </button>
  );
};

const Modal = ({ isOpen, onClose, title, children }: { isOpen: boolean; onClose: () => void; title: string; children: React.ReactNode }) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl animate-in fade-in zoom-in duration-200">
        <div className="p-6 flex items-center justify-between border-b border-slate-100">
          <h3 className="text-xl font-bold text-slate-900">{title}</h3>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
            <X className="w-5 h-5 text-slate-500" />
          </button>
        </div>
        <div className="p-6">
          {children}
        </div>
      </div>
    </div>
  );
};

const LessonReportCard = ({ schedule, classes }: { schedule: ScheduleSession; classes: ClassInfo[] }) => {
  const [topic, setTopic] = useState(schedule.topic || '');
  const [homework, setHomework] = useState(schedule.homework || '');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const cls = classes.find(c => c.id === schedule.classId);

  const handleUpdate = async () => {
    setSaving(true);
    try {
      await updateDoc(doc(db, 'schedules', schedule.id), {
        topic,
        homework
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const hasChanges = topic !== (schedule.topic || '') || homework !== (schedule.homework || '');

  return (
    <Card className="p-4">
      <div className="flex justify-between items-start mb-2">
        <span className="px-2 py-1 bg-indigo-100 text-indigo-600 rounded-lg text-[10px] font-bold uppercase">{schedule.subject}</span>
        <span className="text-[10px] text-slate-400 font-bold">{schedule.date}</span>
      </div>
      <p className="font-bold text-slate-900">{cls?.name || schedule.classId}</p>
      <div className="mt-4 space-y-3">
        <div>
          <label className="text-[10px] font-bold text-slate-400 uppercase">Chủ đề bài học</label>
          <input 
            type="text"
            value={topic}
            placeholder="Nhập chủ đề..."
            className="w-full mt-1 p-2 bg-slate-50 border border-slate-100 rounded-xl text-xs outline-none focus:ring-1 focus:ring-blue-500"
            onChange={(e) => setTopic(e.target.value)}
          />
        </div>
        <div>
          <label className="text-[10px] font-bold text-slate-400 uppercase">Bài tập về nhà</label>
          <textarea 
            rows={2}
            value={homework}
            placeholder="Nhập bài tập..."
            className="w-full mt-1 p-2 bg-slate-50 border border-slate-100 rounded-xl text-xs outline-none focus:ring-1 focus:ring-blue-500 resize-none"
            onChange={(e) => setHomework(e.target.value)}
          />
        </div>
        <Button 
          onClick={handleUpdate} 
          disabled={saving || !hasChanges}
          className="w-full py-2 text-xs flex items-center justify-center gap-2"
          variant={saved ? "secondary" : "primary"}
        >
          {saving ? (
            <>
              <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
              Đang gửi...
            </>
          ) : saved ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-green-500" /> Đã cập nhật
            </>
          ) : (
            <>
              <Send className="w-4 h-4" /> Gửi báo bài
            </>
          )}
        </Button>
      </div>
    </Card>
  );
};

// --- Main App ---

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('home');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<string | null>(null);
  const [selectedSchedule, setSelectedSchedule] = useState<ScheduleSession | null>(null);

  // Data States
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [schedules, setSchedules] = useState<ScheduleSession[]>([]);
  const [tuitions, setTuitions] = useState<TuitionRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [grades, setGrades] = useState<GradeRecord[]>([]);
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [allStudents, setAllStudents] = useState<UserProfile[]>([]);
  const [filterClass, setFilterClass] = useState('');

  // Auth Effect
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
        const isAdminEmail = firebaseUser.email === 'tgame1855@gmail.com';
        
        if (userDoc.exists()) {
          const data = userDoc.data() as UserProfile;
          // Force admin role if email matches
          if (isAdminEmail && (data.role !== 'admin' || data.status !== 'active')) {
            const updatedProfile = { ...data, role: 'admin' as const, status: 'active' as const };
            setProfile(updatedProfile); // Set state first for better UX
            updateDoc(doc(db, 'users', firebaseUser.uid), { 
              role: 'admin', 
              status: 'active' 
            }).catch(err => {
              console.error("Failed to sync admin role to DB:", err);
              // If it fails, it might be due to rules, but state is already updated for UI
            });
          } else {
            setProfile(data);
          }
        } else {
          // New user registration
          const newProfile: UserProfile = {
            uid: firebaseUser.uid,
            name: firebaseUser.displayName || 'Học sinh mới',
            email: firebaseUser.email || '',
            phone: '',
            role: isAdminEmail ? 'admin' : 'student',
            status: isAdminEmail ? 'active' : 'pending',
          };
          setProfile(newProfile); // Set state first
          setDoc(doc(db, 'users', firebaseUser.uid), newProfile).catch(err => {
            console.error("Registration failed:", err);
          });
        }
      } else {
        setProfile(null);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  // Data Sync Effect
  useEffect(() => {
    if (!profile) return;

    const unsubNotifs = onSnapshot(
      query(collection(db, 'notifications'), orderBy('createdAt', 'desc')),
      (snap) => setNotifications(snap.docs.map(d => {
        const data = d.data();
        return { 
          ...data, 
          id: d.id, 
          createdAt: toDateTime(data.createdAt).toISOString() 
        } as any as NotificationItem;
      })),
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );

    const unsubSchedules = onSnapshot(
      query(collection(db, 'schedules'), orderBy('date', 'asc')),
      (snap) => setSchedules(snap.docs.map(d => {
        const data = d.data();
        return { 
          ...data, 
          id: d.id, 
          createdAt: toDateTime(data.createdAt).toISOString() 
        } as any as ScheduleSession;
      })),
      (err) => handleFirestoreError(err, OperationType.LIST, 'schedules')
    );

    if (profile.role === 'student') {
      const unsubTuition = onSnapshot(
        query(collection(db, 'tuition'), where('studentId', '==', profile.uid)),
        (snap) => setTuitions(snap.docs.map(d => {
          const data = d.data();
          return { 
            ...data, 
            id: d.id, 
            createdAt: toDateTime(data.createdAt).toISOString(),
            paidAt: data.paidAt ? toDateTime(data.paidAt).toISOString() : undefined
          } as any as TuitionRecord;
        })),
        (err) => handleFirestoreError(err, OperationType.LIST, 'tuition')
      );
      const unsubAttendance = onSnapshot(
        query(collection(db, 'attendance'), where('studentId', '==', profile.uid)),
        (snap) => setAttendance(snap.docs.map(d => {
          const data = d.data();
          return { 
            ...data, 
            id: d.id, 
            createdAt: toDateTime(data.createdAt).toISOString() 
          } as any as AttendanceRecord;
        })),
        (err) => handleFirestoreError(err, OperationType.LIST, 'attendance')
      );
      const unsubGrades = onSnapshot(
        query(collection(db, 'grades'), where('studentId', '==', profile.uid)),
        (snap) => setGrades(snap.docs.map(d => {
          const data = d.data();
          return { 
            ...data, 
            id: d.id, 
            createdAt: toDateTime(data.createdAt).toISOString() 
          } as any as GradeRecord;
        })),
        (err) => handleFirestoreError(err, OperationType.LIST, 'grades')
      );
      return () => { unsubNotifs(); unsubSchedules(); unsubTuition(); unsubAttendance(); unsubGrades(); };
    } else {
      // Admin Sync
      const unsubStudents = onSnapshot(
        query(collection(db, 'users'), where('role', '==', 'student')),
        (snap) => setAllStudents(snap.docs.map(d => ({ ...d.data(), uid: d.id } as UserProfile))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'users')
      );
      const unsubClasses = onSnapshot(
        collection(db, 'classes'),
        (snap) => setClasses(snap.docs.map(d => ({ ...d.data(), id: d.id } as ClassInfo))),
        (err) => handleFirestoreError(err, OperationType.LIST, 'classes')
      );
      const unsubAllTuition = onSnapshot(
        collection(db, 'tuition'),
        (snap) => setTuitions(snap.docs.map(d => {
          const data = d.data();
          return { 
            ...data, 
            id: d.id, 
            createdAt: toDateTime(data.createdAt).toISOString(),
            paidAt: data.paidAt ? toDateTime(data.paidAt).toISOString() : undefined
          } as any as TuitionRecord;
        })),
        (err) => handleFirestoreError(err, OperationType.LIST, 'tuition')
      );
      const unsubAllAttendance = onSnapshot(
        collection(db, 'attendance'),
        (snap) => setAttendance(snap.docs.map(d => {
          const data = d.data();
          return { 
            ...data, 
            id: d.id, 
            createdAt: toDateTime(data.createdAt).toISOString() 
          } as any as AttendanceRecord;
        })),
        (err) => handleFirestoreError(err, OperationType.LIST, 'attendance')
      );
      const unsubAllGrades = onSnapshot(
        collection(db, 'grades'),
        (snap) => setGrades(snap.docs.map(d => {
          const data = d.data();
          return { 
            ...data, 
            id: d.id, 
            createdAt: toDateTime(data.createdAt).toISOString() 
          } as any as GradeRecord;
        })),
        (err) => handleFirestoreError(err, OperationType.LIST, 'grades')
      );
      return () => { unsubNotifs(); unsubSchedules(); unsubStudents(); unsubClasses(); unsubAllTuition(); unsubAllAttendance(); unsubAllGrades(); };
    }
  }, [profile]);

  const [loginError, setLoginError] = useState<string | null>(null);

  const handleLogin = async () => {
    setLoginError(null);
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error: any) {
      console.error("Login failed", error);
      if (error.code === 'auth/network-request-failed') {
        setLoginError("Lỗi kết nối mạng. Vui lòng kiểm tra internet hoặc tắt trình chặn quảng cáo (Ad-blocker) và thử lại.");
      } else {
        setLoginError("Đăng nhập thất bại. Vui lòng thử lại sau.");
      }
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setProfile(null);
    setLoginError(null);
  };

  const handleAddGrade = async (data: any) => {
    await addDoc(collection(db, 'grades'), {
      ...data,
      createdAt: Timestamp.now()
    });
  };

  const handleAddSchedule = async (data: any) => {
    await addDoc(collection(db, 'schedules'), {
      ...data,
      time: `${data.startTime} - ${data.endTime}`,
      createdAt: Timestamp.now()
    });
  };

  const handleAddTuition = async (data: any) => {
    const tuitionData = {
      ...data,
      year: data.year || new Date().getFullYear(),
      status: 'unpaid',
      createdAt: Timestamp.now()
    };
    const docRef = await addDoc(collection(db, 'tuition'), tuitionData);

    // Send email to student
    const student = allStudents.find(s => s.uid === data.studentId);
    if (student?.email) {
      const html = await generateEmailContent('tuition', {
        studentName: student.name,
        week: data.week,
        year: data.year,
        amount: data.amount
      });
      await sendEmail(student.email, `Thông báo học phí Tuần ${data.week}`, html);
    }
  };

  const handleAddAttendance = async (data: any) => {
    await addDoc(collection(db, 'attendance'), {
      ...data,
      createdAt: Timestamp.now()
    });
  };

  const handleAddNotification = async (data: any) => {
    const docRef = await addDoc(collection(db, 'notifications'), {
      ...data,
      date: new Date().toISOString().split('T')[0],
      createdAt: Timestamp.now()
    });

    // Send email to appropriate students
    const targetStudents = data.targetUserId 
      ? allStudents.filter(s => s.uid === data.targetUserId)
      : data.classId 
        ? allStudents.filter(s => s.classId === data.classId)
        : allStudents;

    for (const student of targetStudents) {
      if (student.email) {
        const html = await generateEmailContent('notification', {
          title: data.title,
          content: data.content
        });
        await sendEmail(student.email, `[Thông báo Lớp Học] ${data.title}`, html);
      }
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50">
        <div className="w-16 h-16 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4"></div>
        <p className="text-slate-600 font-medium animate-pulse">Đang tải dữ liệu...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <Card className="max-w-md w-full p-8 text-center">
          <div className="w-20 h-20 bg-blue-600 rounded-3xl flex items-center justify-center mx-auto mb-6 shadow-lg shadow-blue-200">
            <GraduationCap className="w-10 h-10 text-white" />
          </div>
          <h1 className="text-3xl font-black text-slate-900 mb-2">Lớp Học Của Khanh Lê</h1>
          <p className="text-slate-500 mb-8">Hệ thống quản lý học tập hiện đại, chuyên nghiệp và tự động.</p>
          
          {loginError && (
            <div className="mb-6 p-4 bg-red-50 border border-red-100 rounded-2xl flex items-start gap-3 text-left">
              <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <p className="text-sm text-red-600 font-medium leading-tight">{loginError}</p>
            </div>
          )}

          <Button onClick={handleLogin} className="w-full py-4 text-lg flex items-center justify-center gap-3">
            <img src="https://www.google.com/favicon.ico" className="w-5 h-5 bg-white rounded-full p-0.5" alt="Google" />
            Đăng nhập với Google
          </Button>
        </Card>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50">
        <div className="w-16 h-16 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4"></div>
        <p className="text-slate-600 font-medium animate-pulse">Đang tải hồ sơ...</p>
      </div>
    );
  }

  if (profile.status === 'pending') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <Card className="max-w-md w-full p-8 text-center">
          <AlertCircle className="w-16 h-16 text-amber-500 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-slate-900 mb-2">Chờ duyệt tài khoản</h2>
          <p className="text-slate-500 mb-6">Tài khoản của bạn đang được giáo viên kiểm tra. Vui lòng quay lại sau hoặc liên hệ thầy Khanh Lê.</p>
          <Button variant="outline" onClick={handleLogout} className="w-full">Đăng xuất</Button>
        </Card>
      </div>
    );
  }

  const renderContent = () => {
    if (profile?.role === 'admin') {
      switch (activeTab) {
        case 'overview': return (
          <div className="space-y-8">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Tổng học sinh', value: allStudents.length, icon: Users, color: 'text-blue-600', bg: 'bg-blue-50' },
                { label: 'Số buổi học', value: schedules.length, icon: Calendar, color: 'text-purple-600', bg: 'bg-purple-50' },
                { label: 'Doanh thu', value: tuitions.filter(t => t.status === 'paid').reduce((acc, t) => acc + t.amount, 0).toLocaleString() + 'đ', icon: DollarSign, color: 'text-green-600', bg: 'bg-green-50' },
                { label: 'Chờ duyệt', value: allStudents.filter(s => s.status === 'pending').length, icon: AlertCircle, color: 'text-amber-600', bg: 'bg-amber-50' },
              ].map(s => (
                <Card key={s.label} className="p-4">
                  <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center mb-3", s.bg)}>
                    <s.icon className={cn("w-6 h-6", s.color)} />
                  </div>
                  <p className="text-xs font-bold text-slate-400 uppercase">{s.label}</p>
                  <p className="text-xl font-black text-slate-900">{s.value}</p>
                </Card>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card className="p-6">
                <h3 className="font-bold text-slate-900 mb-4">Học sinh mới đăng ký</h3>
                <div className="space-y-4">
                  {allStudents.filter(s => s.status === 'pending').map(s => (
                    <div key={s.uid} className="flex items-center justify-between p-3 bg-slate-50 rounded-2xl border border-slate-100">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-slate-200 rounded-full flex items-center justify-center font-bold text-slate-500">
                          {s.name ? s.name[0] : '?'}
                        </div>
                        <div>
                          <p className="font-bold text-sm text-slate-900">{s.name || 'Học sinh'}</p>
                          <p className="text-xs text-slate-500">{s.email}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <select 
                          className="text-[10px] p-1 bg-white border border-slate-200 rounded-lg outline-none"
                          onChange={(e) => {
                            const val = e.target.value;
                            (s as any)._tempClassId = val;
                          }}
                        >
                          <option value="">Xếp lớp</option>
                          <option value="Lớp A">Lớp A</option>
                          <option value="Lớp B">Lớp B</option>
                        </select>
                        <Button variant="primary" className="text-xs py-1.5" onClick={async () => {
                          await updateDoc(doc(db, 'users', s.uid), { 
                            status: 'active',
                            classId: (s as any)._tempClassId || ''
                          });
                        }}>Duyệt</Button>
                      </div>
                    </div>
                  ))}
                  {allStudents.filter(s => s.status === 'pending').length === 0 && <p className="text-center py-4 text-slate-400 text-sm">Không có yêu cầu mới.</p>}
                </div>
              </Card>

              <Card className="p-6">
                <h3 className="font-bold text-slate-900 mb-4">Học phí chờ xác nhận</h3>
                <div className="space-y-4">
                  {tuitions.filter(t => t.status === 'pending').map(t => {
                    const student = allStudents.find(s => s.uid === t.studentId);
                    return (
                      <div key={t.id} className="flex items-center justify-between p-3 bg-slate-50 rounded-2xl border border-slate-100">
                        <div>
                          <p className="font-bold text-sm text-slate-900">{student?.name}</p>
                          <p className="text-xs text-slate-500">Tuần {t.week} • {t.amount.toLocaleString()}đ</p>
                        </div>
                        <Button variant="primary" className="text-xs py-1.5" onClick={async () => {
                          await updateDoc(doc(db, 'tuition', t.id), { status: 'paid' });
                          // Send thank you email
                          if (student?.email) {
                            const html = await generateEmailContent('thank_you', {
                              studentName: student.name,
                              week: t.week,
                              year: t.year
                            });
                            await sendEmail(student.email, `Cảm ơn bạn đã đóng học phí Tuần ${t.week}`, html);
                          }
                        }}>Xác nhận</Button>
                      </div>
                    );
                  })}
                  {tuitions.filter(t => t.status === 'pending').length === 0 && <p className="text-center py-4 text-slate-400 text-sm">Không có thanh toán chờ duyệt.</p>}
                </div>
              </Card>
            </div>
          </div>
        );
        case 'students': return (
          <div className="space-y-4">
            <h3 className="text-xl font-bold text-slate-900">Danh sách học sinh</h3>
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 border-b border-slate-100">
                    <tr>
                      <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Học sinh</th>
                      <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Lớp</th>
                      <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Trạng thái</th>
                      <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Hành động</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {allStudents.map(s => (
                      <tr key={s.uid}>
                        <td className="px-6 py-4">
                          <p className="font-bold text-slate-900">{s.name || 'Học sinh'}</p>
                          <p className="text-xs text-slate-500">{s.email}</p>
                        </td>
                        <td className="px-6 py-4">
                          <select 
                            className="text-xs p-1 bg-slate-50 border border-slate-100 rounded-lg outline-none focus:ring-1 focus:ring-blue-500"
                            value={s.classId || ''}
                            onChange={async (e) => {
                              await updateDoc(doc(db, 'users', s.uid), { classId: e.target.value });
                            }}
                          >
                            <option value="">Chưa xếp lớp</option>
                            <option value="Lớp A">Lớp A</option>
                            <option value="Lớp B">Lớp B</option>
                          </select>
                        </td>
                        <td className="px-6 py-4">
                          <span className={cn("px-2 py-1 rounded-full text-[10px] font-bold uppercase", s.status === 'active' ? "bg-green-100 text-green-600" : "bg-amber-100 text-amber-600")}>
                            {s.status}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          <Button variant="ghost" className="text-xs">Chi tiết</Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        );
        case 'schedule': return (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-slate-900">Lịch học hiện tại</h3>
              <Button variant="primary" className="text-xs" onClick={() => setActiveModal('schedule')}>Thêm lịch học</Button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {schedules.map(s => {
                const cls = classes.find(c => c.id === s.classId);
                return (
                  <Card key={s.id} className="p-4">
                    <div className="flex justify-between items-start mb-2">
                      <span className="px-2 py-1 bg-blue-100 text-blue-600 rounded-lg text-[10px] font-bold uppercase">{s.subject}</span>
                      <button className="text-slate-400 hover:text-red-500" onClick={async () => await deleteDoc(doc(db, 'schedules', s.id))}><Trash2 className="w-4 h-4" /></button>
                    </div>
                    <p className="font-bold text-slate-900">{cls?.name || s.classId}</p>
                    <p className="text-xs text-slate-500 flex items-center gap-1 mt-1"><Calendar className="w-3 h-3" /> {s.date}</p>
                    <p className="text-xs text-slate-500 flex items-center gap-1 mt-1"><Clock className="w-3 h-3" /> {s.time}</p>
                    <Button 
                      variant="outline" 
                      className="w-full mt-4 text-xs py-2"
                      onClick={() => setSelectedSchedule(s)}
                    >
                      Chi tiết điểm danh
                    </Button>
                  </Card>
                );
              })}
            </div>
          </div>
        );
        case 'lesson-report': return (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <h3 className="font-bold text-slate-900">Báo bài cho lớp</h3>
                <Button variant="primary" className="text-[10px] py-1 px-3" onClick={() => setActiveModal('schedule')}>
                  <Plus className="w-3 h-3 mr-1" /> Thêm buổi học
                </Button>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto pb-2 sm:pb-0 scrollbar-hide">
                <button 
                  onClick={() => setFilterClass('')}
                  className={cn(
                    "px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all",
                    filterClass === '' ? "bg-blue-600 text-white" : "bg-white text-slate-600 border border-slate-100"
                  )}
                >
                  Tất cả
                </button>
                <button 
                  onClick={() => setFilterClass('Lớp A')}
                  className={cn(
                    "px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all",
                    filterClass === 'Lớp A' ? "bg-blue-600 text-white" : "bg-white text-slate-600 border border-slate-100"
                  )}
                >
                  Lớp A
                </button>
                <button 
                  onClick={() => setFilterClass('Lớp B')}
                  className={cn(
                    "px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all",
                    filterClass === 'Lớp B' ? "bg-blue-600 text-white" : "bg-white text-slate-600 border border-slate-100"
                  )}
                >
                  Lớp B
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {schedules
                .filter(s => !filterClass || s.classId === filterClass)
                .sort((a, b) => b.date.localeCompare(a.date))
                .map(s => (
                  <LessonReportCard key={s.id} schedule={s} classes={classes} />
                ))}
              {schedules.filter(s => !filterClass || s.classId === filterClass).length === 0 && (
                <div className="col-span-full py-20 text-center bg-white rounded-3xl border border-dashed border-slate-200">
                  <FileText className="w-12 h-12 text-slate-300 mx-auto mb-3 opacity-20" />
                  <p className="text-slate-400 font-medium">Chưa có buổi học nào cho {filterClass || "các lớp"}.</p>
                  <Button variant="outline" className="mt-4 text-xs" onClick={() => setActiveModal('schedule')}>Tạo buổi học ngay</Button>
                </div>
              )}
            </div>
          </div>
        );
        case 'tuition': return (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-slate-900">Quản lý học phí & Lịch sử giao dịch</h3>
              <Button variant="primary" className="text-xs" onClick={() => setActiveModal('tuition')}>Tạo hóa đơn</Button>
            </div>
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 border-b border-slate-100">
                    <tr>
                      <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Học sinh</th>
                      <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Tuần</th>
                      <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Số tiền</th>
                      <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Ngày tạo</th>
                      <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Trạng thái</th>
                      <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Hành động</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tuitions.sort((a, b) => b.week - a.week).map(t => {
                      const student = allStudents.find(s => s.uid === t.studentId);
                      return (
                        <tr key={t.id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="px-6 py-4">
                            <p className="font-bold text-slate-900">{student?.name}</p>
                            <p className="text-[10px] text-slate-500">{student?.email}</p>
                          </td>
                          <td className="px-6 py-4 text-sm text-slate-600">Tuần {t.week}</td>
                          <td className="px-6 py-4 text-sm font-bold text-slate-900">{t.amount.toLocaleString()}đ</td>
                          <td className="px-6 py-4 text-xs text-slate-500">
                            {format(toDateTime((t as any).createdAt), 'dd/MM/yyyy')}
                          </td>
                          <td className="px-6 py-4">
                            <span className={cn(
                              "px-2 py-1 rounded-full text-[10px] font-bold uppercase",
                              t.status === 'paid' ? "bg-green-100 text-green-600" : 
                              t.status === 'pending' ? "bg-amber-100 text-amber-600" : "bg-red-100 text-red-600"
                            )}>
                              {t.status === 'paid' ? "Đã đóng" : t.status === 'pending' ? "Chờ duyệt" : "Chưa đóng"}
                            </span>
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-2">
                              {t.status === 'pending' && (
                                <Button variant="primary" className="text-[10px] py-1 px-3" onClick={async () => {
                                  await updateDoc(doc(db, 'tuition', t.id), { status: 'paid' });
                                  // Send thank you email
                                  if (student?.email) {
                                    const html = await generateEmailContent('thank_you', {
                                      studentName: student.name,
                                      week: t.week,
                                      year: t.year
                                    });
                                    await sendEmail(student.email, `Cảm ơn bạn đã đóng học phí Tuần ${t.week}`, html);
                                  }
                                }}>Duyệt</Button>
                              )}
                              <button className="text-slate-400 hover:text-red-500 transition-colors" onClick={async () => await deleteDoc(doc(db, 'tuition', t.id))}>
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        );
        case 'attendance': return (
          <div className="space-y-4">
            <h3 className="text-xl font-bold text-slate-900">Lịch sử điểm danh</h3>
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 border-b border-slate-100">
                    <tr>
                      <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Học sinh</th>
                      <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Ngày</th>
                      <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Trạng thái</th>
                      <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {attendance.sort((a, b) => b.date.localeCompare(a.date)).map(a => {
                      const student = allStudents.find(s => s.uid === a.studentId);
                      return (
                        <tr key={a.id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="px-6 py-4">
                            <p className="font-bold text-slate-900">{student?.name}</p>
                            <p className="text-[10px] text-slate-500">{student?.email}</p>
                          </td>
                          <td className="px-6 py-4 text-sm text-slate-600">
                            {format(toDateTime(a.date), 'dd/MM/yyyy')}
                          </td>
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-2">
                              <div className={cn(
                                "w-6 h-6 rounded-lg flex items-center justify-center",
                                a.status === 'present' ? "bg-green-100 text-green-600" : 
                                a.status === 'late' ? "bg-amber-100 text-amber-600" : "bg-red-100 text-red-600"
                              )}>
                                {a.status === 'present' ? <CheckCircle2 className="w-4 h-4" /> : 
                                 a.status === 'late' ? <Clock className="w-4 h-4" /> : <X className="w-4 h-4" />}
                              </div>
                              <span className={cn(
                                "text-xs font-bold",
                                a.status === 'present' ? "text-green-600" : 
                                a.status === 'late' ? "text-amber-600" : "text-red-600"
                              )}>
                                {a.status === 'present' ? 'Có mặt' : a.status === 'late' ? 'Đi muộn' : 'Vắng mặt'}
                              </span>
                            </div>
                          </td>
                          <td className="px-6 py-4 text-xs text-slate-500 italic">
                            {a.reason || '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        );
        case 'grades': return (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-slate-900">Quản lý điểm số</h3>
              <Button variant="primary" className="text-xs" onClick={() => setActiveModal('grade')}>Nhập điểm</Button>
            </div>
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 border-b border-slate-100">
                    <tr>
                      <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Học sinh</th>
                      <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Môn học</th>
                      <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Loại</th>
                      <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Điểm</th>
                      <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Hành động</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {grades.map(g => {
                      const student = allStudents.find(s => s.uid === g.studentId);
                      return (
                        <tr key={g.id}>
                          <td className="px-6 py-4 font-bold text-slate-900">{student?.name}</td>
                          <td className="px-6 py-4 text-sm text-slate-600">{g.subject}</td>
                          <td className="px-6 py-4 text-sm text-slate-600">{g.type}</td>
                          <td className="px-6 py-4 font-bold text-blue-600">{g.score}</td>
                          <td className="px-6 py-4">
                            <button className="text-slate-400 hover:text-red-500" onClick={async () => await deleteDoc(doc(db, 'grades', g.id))}><Trash2 className="w-4 h-4" /></button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        );
        case 'chat': return <AdminChat students={allStudents} />;
        case 'notifications': return (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-slate-900">Thông báo đã gửi</h3>
              <Button variant="primary" className="text-xs" onClick={() => setActiveModal('notification')}>Gửi thông báo</Button>
            </div>
            <div className="space-y-3">
              {notifications.map(n => (
                <Card key={n.id} className="p-4 flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center text-blue-600">
                      <Bell className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-bold text-slate-900">{n.title}</h4>
                      <p className="text-xs text-slate-500">{n.date}</p>
                    </div>
                  </div>
                  <button className="text-slate-400 hover:text-red-500" onClick={async () => await deleteDoc(doc(db, 'notifications', n.id))}><Trash2 className="w-4 h-4" /></button>
                </Card>
              ))}
            </div>
          </div>
        );
        default: return <div className="text-center py-20 text-slate-400">Chọn một mục từ menu</div>;
      }
    }
    
    const studentSchedules = profile?.role === 'student' 
      ? schedules.filter(s => s.classId === profile.classId)
      : schedules;

    const studentNotifications = profile?.role === 'student'
      ? notifications.filter(n => !n.classId || n.classId === profile.classId || n.targetUserId === profile.uid)
      : notifications;

    switch (activeTab) {
      case 'home': return <StudentHome profile={profile!} schedules={studentSchedules} notifications={studentNotifications} tuitions={tuitions} attendance={attendance} />;
      case 'schedule': return <StudentSchedule schedules={studentSchedules} attendance={attendance} profile={profile!} />;
      case 'notifications': return <StudentNotifications notifications={studentNotifications} />;
      case 'chat': return <StudentChat profile={profile!} />;
      case 'tuition': return <StudentTuition profile={profile!} tuitions={tuitions} />;
      case 'attendance': return <StudentAttendance profile={profile!} attendance={attendance} schedules={studentSchedules} />;
      case 'grades': return <StudentGrades grades={grades.filter(g => g.studentId === profile?.uid)} />;
      case 'account': return <StudentAccount profile={profile!} onLogout={handleLogout} />;
      default: return null;
    }
  };

  const navItems = profile?.role === 'admin' ? [
    { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
    { id: 'students', label: 'Học sinh', icon: Users },
    { id: 'schedule', label: 'Lịch học', icon: Calendar },
    { id: 'lesson-report', label: 'Báo bài', icon: FileText },
    { id: 'tuition', label: 'Học phí', icon: DollarSign },
    { id: 'attendance', label: 'Điểm danh', icon: ClipboardCheck },
    { id: 'grades', label: 'Điểm số', icon: GraduationCap },
    { id: 'chat', label: 'Tin nhắn', icon: MessageCircle },
    { id: 'notifications', label: 'Thông báo', icon: Bell },
  ] : [
    { id: 'home', label: 'Trang chủ', icon: LayoutDashboard },
    { id: 'schedule', label: 'Lịch học', icon: Calendar },
    { id: 'chat', label: 'Nhắn tin', icon: MessageCircle },
    { id: 'tuition', label: 'Học phí', icon: CreditCard },
    { id: 'grades', label: 'Bảng điểm', icon: GraduationCap },
    { id: 'account', label: 'Tài khoản', icon: UserIcon },
  ];

  return (
    <div className="min-h-screen bg-slate-50 pb-20 md:pb-0 md:pl-64">
      {/* Mobile Header */}
      <header className="md:hidden bg-white border-b border-slate-100 px-4 py-3 sticky top-0 z-30 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center">
            <GraduationCap className="w-5 h-5 text-white" />
          </div>
          <span className="font-bold text-slate-900">Lớp Học Của Khanh Lê</span>
        </div>
        <button onClick={() => setIsSidebarOpen(true)} className="p-2 hover:bg-slate-100 rounded-lg">
          <Menu className="w-6 h-6 text-slate-600" />
        </button>
      </header>

      {/* Sidebar (Desktop & Mobile Overlay) */}
      <aside className={cn(
        "fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-100 transform transition-transform duration-300 ease-in-out md:translate-x-0",
        isSidebarOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className="p-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-blue-100">
              <GraduationCap className="w-6 h-6 text-white" />
            </div>
            <span className="font-bold text-xl text-slate-900">Lớp Học Của Khanh Lê</span>
          </div>
          <button onClick={() => setIsSidebarOpen(false)} className="md:hidden p-2 hover:bg-slate-100 rounded-lg">
            <X className="w-5 h-5 text-slate-500" />
          </button>
        </div>

        <nav className="px-4 py-2 space-y-1">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => { setActiveTab(item.id); setIsSidebarOpen(false); }}
              className={cn(
                "w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium transition-all",
                activeTab === item.id 
                  ? "bg-blue-50 text-blue-600" 
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              )}
            >
              <item.icon className={cn("w-5 h-5", activeTab === item.id ? "text-blue-600" : "text-slate-400")} />
              {item.label}
            </button>
          ))}
        </nav>

        <div className="absolute bottom-0 left-0 right-0 p-4 border-t border-slate-100">
          <button onClick={handleLogout} className="w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-red-600 hover:bg-red-50 transition-colors">
            <LogOut className="w-5 h-5" /> Đăng xuất
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="p-4 md:p-8 max-w-6xl mx-auto">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab + (profile?.role || '')}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
          >
            {renderContent()}
          </motion.div>
        </AnimatePresence>

        {profile?.role === 'admin' && (
          <>
            <AdminModals 
              activeModal={activeModal} 
              setActiveModal={setActiveModal} 
              students={allStudents} 
              classes={classes}
              filterClass={filterClass}
              onAddGrade={handleAddGrade}
              onAddSchedule={handleAddSchedule}
              onAddTuition={handleAddTuition}
              onAddAttendance={handleAddAttendance}
              onAddNotification={handleAddNotification}
            />
            
            <Modal 
              isOpen={!!selectedSchedule} 
              onClose={() => setSelectedSchedule(null)} 
              title={`Chi tiết điểm danh - ${selectedSchedule?.subject}`}
            >
              <div className="space-y-4">
                <div className="p-4 bg-blue-50 rounded-2xl border border-blue-100 mb-6">
                  <p className="text-sm font-bold text-blue-900">{selectedSchedule?.date}</p>
                  <p className="text-xs text-blue-600">{selectedSchedule?.time}</p>
                </div>

                <div className="space-y-3">
                  <h4 className="font-bold text-slate-900 text-sm">Danh sách học sinh ({allStudents.filter(s => s.classId === selectedSchedule?.classId).length})</h4>
                  <div className="divide-y divide-slate-100">
                    {allStudents
                      .filter(s => s.classId === selectedSchedule?.classId)
                      .map(student => {
                        const record = attendance.find(a => a.studentId === student.uid && a.date === selectedSchedule?.date && a.scheduleId === selectedSchedule?.id);
                        return (
                          <div key={student.uid} className="py-3 flex items-center justify-between">
                            <div>
                              <p className="font-bold text-sm text-slate-900">{student.name}</p>
                              <p className="text-[10px] text-slate-500">{student.email}</p>
                            </div>
                            <div className="text-right">
                              {record ? (
                                <div className="flex flex-col items-end">
                                  <span className={cn(
                                    "px-2 py-1 rounded-full text-[10px] font-bold uppercase",
                                    record.status === 'present' ? "bg-green-100 text-green-600" : 
                                    record.status === 'late' ? "bg-amber-100 text-amber-600" : "bg-red-100 text-red-600"
                                  )}>
                                    {record.status === 'present' ? 'Có mặt' : record.status === 'late' ? 'Đi muộn' : 'Vắng mặt'}
                                  </span>
                                  {record.reason && (
                                    <p className="text-[10px] text-slate-400 mt-1 italic max-w-[150px] truncate" title={record.reason}>
                                      Lý do: {record.reason}
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <span className="px-2 py-1 bg-slate-100 text-slate-400 rounded-full text-[10px] font-bold uppercase">
                                  Chưa điểm danh
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              </div>
            </Modal>
          </>
        )}
      </main>

      {/* Mobile Tab Bar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-slate-100 flex items-center justify-around px-2 py-3 z-30">
        {navItems.map((item) => (
          <button
            key={item.id}
            onClick={() => setActiveTab(item.id)}
            className="flex flex-col items-center gap-1"
          >
            <item.icon className={cn("w-6 h-6", activeTab === item.id ? "text-blue-600" : "text-slate-400")} />
            <span className={cn("text-[10px] font-medium", activeTab === item.id ? "text-blue-600" : "text-slate-400")}>
              {item.label}
            </span>
          </button>
        ))}
      </nav>
    </div>
  );
}

// --- Student Pages ---

function StudentHome({ profile, schedules, notifications, tuitions, attendance }: { profile: UserProfile, schedules: ScheduleSession[], notifications: NotificationItem[], tuitions: TuitionRecord[], attendance: AttendanceRecord[] }) {
  const today = format(new Date(), 'yyyy-MM-dd');
  const todaySchedule = schedules.find(s => s.date === today);
  const unpaidTuition = tuitions.find(t => t.status === 'unpaid');
  const hasCheckedIn = attendance.some(a => a.date === today);

  const handleQuickAttendance = async (status: 'present' | 'late' | 'absent') => {
    if (hasCheckedIn || !todaySchedule) return;
    await addDoc(collection(db, 'attendance'), {
      studentId: profile.uid,
      scheduleId: todaySchedule.id,
      date: today,
      status,
      reason: status === 'absent' ? 'Báo vắng từ trang chủ' : ''
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Xin chào, {profile.name} 👋</h1>
          <p className="text-slate-500">Chúc bạn một ngày học tập hiệu quả!</p>
        </div>
        <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-white rounded-full border border-slate-100 shadow-sm">
          <div className={cn("w-2 h-2 rounded-full", unpaidTuition ? "bg-red-500" : "bg-green-500")} />
          <span className="text-xs font-medium text-slate-600">
            {unpaidTuition ? "Chưa đóng học phí" : "Đã đóng học phí"}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Today's Schedule */}
        <Card className="p-6 bg-blue-600 text-white border-none shadow-lg shadow-blue-200">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Calendar className="w-5 h-5" /> Lịch học hôm nay
            </h2>
            <span className="text-xs bg-white/20 px-2 py-1 rounded-lg backdrop-blur-md">
              {format(new Date(), 'dd/MM/yyyy')}
            </span>
          </div>
          {todaySchedule ? (
            <div className="space-y-4">
              <div>
                <p className="text-blue-100 text-sm">Thời gian</p>
                <p className="text-xl font-bold">{todaySchedule.startTime} - {todaySchedule.endTime}</p>
              </div>
              <div className="flex items-center gap-4">
                <div className="flex-1">
                  <p className="text-blue-100 text-sm">Môn học</p>
                  <p className="font-bold">{todaySchedule.subject}</p>
                </div>
                <div className="flex-1 text-right">
                  <p className="text-blue-100 text-sm">Giáo viên</p>
                  <p className="font-bold">Khanh Lê</p>
                </div>
              </div>
              <div className="flex gap-2 pt-2">
                {!hasCheckedIn ? (
                  <>
                    <Button 
                      variant="secondary" 
                      className="flex-1 bg-white text-blue-600 hover:bg-blue-50"
                      onClick={() => handleQuickAttendance('present')}
                    >
                      Điểm danh
                    </Button>
                    <Button 
                      variant="ghost" 
                      className="flex-1 text-white hover:bg-white/10 border border-white/20"
                      onClick={() => handleQuickAttendance('late')}
                    >
                      Báo muộn
                    </Button>
                  </>
                ) : (
                  <div className="flex-1 py-2 bg-white/20 rounded-xl text-center text-xs font-bold flex items-center justify-center gap-2">
                    <CheckCircle2 className="w-4 h-4" /> Đã điểm danh
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="py-8 text-center bg-white/10 rounded-2xl border border-white/10">
              <p className="text-blue-100">Hôm nay bạn không có lịch học.</p>
            </div>
          )}
        </Card>

        {/* New Notifications */}
        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Bell className="w-5 h-5 text-blue-600" /> Thông báo mới
            </h2>
            <button className="text-sm text-blue-600 font-medium hover:underline">Xem tất cả</button>
          </div>
          <div className="space-y-3">
            {notifications.slice(0, 3).map(notif => (
              <div key={notif.id} className="p-3 rounded-xl bg-slate-50 border border-slate-100 flex gap-3 items-start">
                <div className={cn(
                  "mt-1 w-2 h-2 rounded-full shrink-0",
                  notif.type === 'important' ? "bg-red-500" : "bg-blue-500"
                )} />
                <div>
                  <p className="font-bold text-slate-900 text-sm leading-tight">{notif.title}</p>
                  <p className="text-xs text-slate-500 mt-1 line-clamp-1">{notif.content}</p>
                </div>
              </div>
            ))}
            {notifications.length === 0 && <p className="text-center py-4 text-slate-400 text-sm">Không có thông báo mới.</p>}
          </div>
        </Card>
      </div>

      {/* Lesson Report */}
      <Card className="p-6">
        <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
          <FileText className="w-5 h-5 text-blue-600" /> Báo bài gần nhất
        </h2>
        {schedules.filter(s => s.classId === profile.classId && (s.topic || s.homework)).slice(-1).map(s => (
          <div key={s.id} className="space-y-4">
            <div className="p-4 rounded-2xl bg-blue-50 border border-blue-100">
              <h3 className="font-bold text-blue-900 mb-1">Nội dung bài học:</h3>
              <p className="text-slate-700 text-sm">{s.topic || "Chưa cập nhật"}</p>
            </div>
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-100">
              <h3 className="font-bold text-amber-900 mb-1">Bài tập về nhà:</h3>
              <p className="text-slate-700 text-sm">{s.homework || "Chưa có bài tập"}</p>
            </div>
            {s.attachments && s.attachments.length > 0 && (
              <div className="flex gap-2">
                {s.attachments.map((url, i) => (
                  <a key={i} href={url} target="_blank" rel="noreferrer" className="flex items-center gap-2 px-3 py-2 bg-slate-100 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-200 transition-colors">
                    <ImageIcon className="w-4 h-4" /> Tài liệu {i + 1}
                  </a>
                ))}
              </div>
            )}
          </div>
        ))}
      </Card>
    </div>
  );
}

function StudentSchedule({ schedules, attendance, profile }: { schedules: ScheduleSession[], attendance: AttendanceRecord[], profile: UserProfile }) {
  const today = format(new Date(), 'yyyy-MM-dd');

  const handleQuickAttendance = async (status: 'present' | 'late' | 'absent', scheduleId: string) => {
    const hasCheckedIn = attendance.some(a => a.date === today && a.scheduleId === scheduleId);
    if (hasCheckedIn) return;
    await addDoc(collection(db, 'attendance'), {
      studentId: profile.uid,
      scheduleId,
      date: today,
      status,
      reason: status === 'absent' ? 'Báo vắng từ lịch học' : ''
    });
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Lịch học của tôi</h1>
      <div className="space-y-4">
        {['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'].map(day => {
          const daySchedules = schedules.filter(s => {
            const d = toDateTime(s.date).getDay();
            const vietDay = d === 0 ? 'Chủ nhật' : `Thứ ${d + 1}`;
            return vietDay === day;
          });

          return (
            <div key={day} className="space-y-2">
              <h3 className="font-bold text-slate-400 text-sm uppercase tracking-wider">{day}</h3>
              {daySchedules.length > 0 ? (
                daySchedules.map(s => {
                  const isToday = s.date === today;
                  const hasCheckedInToday = attendance.some(a => a.date === today);

                  return (
                    <Card key={s.id} className="p-4 hover:border-blue-200 transition-colors cursor-pointer">
                      <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 bg-blue-50 rounded-xl flex items-center justify-center text-blue-600 font-bold">
                            {s.startTime.split(':')[0]}h
                          </div>
                          <div>
                            <p className="font-bold text-slate-900">{s.subject} - {s.classId}</p>
                            <p className="text-sm text-slate-500">{s.startTime} – {s.endTime}</p>
                          </div>
                        </div>
                        <ChevronRight className="w-5 h-5 text-slate-300" />
                      </div>

                      {(s.topic || s.homework) && (
                        <div className="mb-4 p-3 bg-slate-50 rounded-xl border border-slate-100 space-y-2">
                          {s.topic && (
                            <div>
                              <span className="text-[10px] font-bold text-slate-400 uppercase block">Chủ đề bài học</span>
                              <p className="text-xs font-bold text-slate-700">{s.topic}</p>
                            </div>
                          )}
                          {s.homework && (
                            <div>
                              <span className="text-[10px] font-bold text-slate-400 uppercase block">Bài tập về nhà</span>
                              <p className="text-xs text-slate-600 italic">{s.homework}</p>
                            </div>
                          )}
                        </div>
                      )}
                      
                      {isToday && (
                        <div className="flex gap-2 pt-2 border-t border-slate-50 mt-2">
                          {!hasCheckedInToday ? (
                            <>
                              <button 
                                onClick={(e) => { e.stopPropagation(); handleQuickAttendance('present', s.id); }}
                                className="flex-1 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700 transition-colors"
                              >
                                Điểm danh
                              </button>
                              <button 
                                onClick={(e) => { e.stopPropagation(); handleQuickAttendance('late', s.id); }}
                                className="flex-1 py-2 bg-amber-500 text-white rounded-xl text-xs font-bold hover:bg-amber-600 transition-colors"
                              >
                                Báo muộn
                              </button>
                            </>
                          ) : (
                            <div className="flex-1 py-2 bg-green-50 text-green-600 rounded-xl text-xs font-bold flex items-center justify-center gap-2">
                              <CheckCircle2 className="w-4 h-4" /> Đã điểm danh
                            </div>
                          )}
                        </div>
                      )}
                    </Card>
                  );
                })
              ) : (
                <div className="p-4 rounded-2xl border border-dashed border-slate-200 text-center text-slate-400 text-sm">
                  Không có lịch học
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function StudentNotifications({ notifications }: { notifications: NotificationItem[] }) {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Thông báo</h1>
      <div className="space-y-4">
      <AnimatePresence>
        {notifications.map(notif => (
          <motion.div
            key={notif.id}
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            layout
          >
            <Card className="p-6 relative overflow-hidden group hover:shadow-md transition-shadow">
              {notif.type === 'important' && <div className="absolute top-0 left-0 w-1.5 h-full bg-red-500" />}
              {!notif.type || notif.type === 'info' && <div className="absolute top-0 left-0 w-1.5 h-full bg-blue-500" />}
              
              <div className="flex justify-between items-start mb-3">
                <div className="flex items-center gap-2">
                  <div className={cn(
                    "w-8 h-8 rounded-lg flex items-center justify-center",
                    notif.type === 'important' ? "bg-red-50 text-red-500" : "bg-blue-50 text-blue-500"
                  )}>
                    {notif.type === 'important' ? <AlertCircle className="w-5 h-5" /> : <Bell className="w-5 h-5" />}
                  </div>
                  <h3 className={cn("font-bold text-lg", notif.type === 'important' ? "text-red-700" : "text-slate-900")}>
                    {notif.title}
                  </h3>
                </div>
                <span className="text-xs text-slate-400 bg-slate-50 px-2 py-1 rounded-md font-medium">
                  {format(toDateTime(notif.createdAt), 'dd/MM/yyyy HH:mm')}
                </span>
              </div>
              
              <div className="pl-10">
                <p className="text-slate-600 leading-relaxed text-sm">{notif.content}</p>
                
                {notif.classId && (
                  <span className="inline-block mt-4 px-2 py-0.5 bg-slate-100 text-slate-500 rounded text-[10px] font-bold uppercase">
                    {notif.classId}
                  </span>
                )}
              </div>
            </Card>
          </motion.div>
        ))}
      </AnimatePresence>
      {notifications.length === 0 && (
        <div className="text-center py-20 bg-white rounded-3xl border border-dashed border-slate-200">
          <Bell className="w-12 h-12 text-slate-200 mx-auto mb-3" />
          <p className="text-slate-400">Không có thông báo nào.</p>
        </div>
      )}
    </div>
    </div>
  );
}

function StudentChat({ profile }: { profile: UserProfile }) {
  const [msg, setMsg] = useState('');
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);

  useEffect(() => {
    const q = query(
      collection(db, 'messages'),
      or(
        and(where('senderId', '==', profile.uid), where('receiverId', '==', 'admin')),
        and(where('senderId', '==', 'admin'), where('receiverId', '==', profile.uid))
      ),
      orderBy('createdAt', 'asc')
    );
    return onSnapshot(q, (snap) => {
      setChatHistory(snap.docs.map(d => {
        const data = d.data();
        return { 
          ...data, 
          id: d.id, 
          createdAt: toDateTime(data.createdAt).toISOString() 
        } as any as ChatMessage;
      }));
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'messages'));
  }, [profile.uid]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msg.trim()) return;
    await addDoc(collection(db, 'messages'), {
      senderId: profile.uid,
      receiverId: 'admin',
      content: msg,
      createdAt: new Date().toISOString(),
      type: 'text'
    });
    setMsg('');
  };

  return (
    <div className="h-[calc(100vh-12rem)] md:h-[calc(100vh-8rem)] flex flex-col bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden">
      <div className="p-4 border-b border-slate-100 flex items-center gap-3 bg-white">
        <div className="w-10 h-10 bg-blue-600 rounded-full flex items-center justify-center text-white font-bold">K</div>
        <div>
          <p className="font-bold text-slate-900">Thầy Khanh Lê</p>
          <p className="text-xs text-green-500 flex items-center gap-1">
            <span className="w-2 h-2 bg-green-500 rounded-full" /> Đang hoạt động
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/50">
        {chatHistory.map(m => (
          <div key={m.id} className={cn("flex", m.senderId === profile.uid ? "justify-end" : "justify-start")}>
            <div className={cn(
              "max-w-[80%] p-3 rounded-2xl text-sm shadow-sm",
              m.senderId === profile.uid 
                ? "bg-blue-600 text-white rounded-tr-none" 
                : "bg-white text-slate-800 rounded-tl-none border border-slate-100"
            )}>
              {m.content}
              <p className={cn("text-[10px] mt-1 opacity-70 text-right")}>
                {format(toDateTime(m.createdAt), 'HH:mm')}
              </p>
            </div>
          </div>
        ))}
      </div>

      <form onSubmit={sendMessage} className="p-4 bg-white border-t border-slate-100 flex gap-2">
        <input
          type="text"
          value={msg}
          onChange={(e) => setMsg(e.target.value)}
          placeholder="Nhập tin nhắn..."
          className="flex-1 bg-slate-100 border-none rounded-xl px-4 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
        />
        <button type="submit" className="p-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors">
          <Send className="w-5 h-5" />
        </button>
      </form>
    </div>
  );
}

function AdminChat({ students }: { students: UserProfile[] }) {
  const [selectedStudent, setSelectedStudent] = useState<UserProfile | null>(null);
  const [msg, setMsg] = useState('');
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);

  useEffect(() => {
    if (!selectedStudent) return;
    const q = query(
      collection(db, 'messages'),
      or(
        and(where('senderId', '==', 'admin'), where('receiverId', '==', selectedStudent.uid)),
        and(where('senderId', '==', selectedStudent.uid), where('receiverId', '==', 'admin'))
      ),
      orderBy('createdAt', 'asc')
    );
    return onSnapshot(q, (snap) => {
      setChatHistory(snap.docs.map(d => {
        const data = d.data();
        return { 
          ...data, 
          id: d.id, 
          createdAt: toDateTime(data.createdAt).toISOString() 
        } as any as ChatMessage;
      }));
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'messages'));
  }, [selectedStudent]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msg.trim() || !selectedStudent) return;
    await addDoc(collection(db, 'messages'), {
      senderId: 'admin',
      receiverId: selectedStudent.uid,
      content: msg,
      createdAt: new Date().toISOString(),
      type: 'text'
    });
    setMsg('');
  };

  return (
    <div className="h-[calc(100vh-12rem)] md:h-[calc(100vh-8rem)] flex bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden">
      {/* Student List */}
      <div className="w-1/3 border-r border-slate-100 flex flex-col bg-slate-50/30">
        <div className="p-4 border-b border-slate-100 font-bold text-slate-900">Học sinh</div>
        <div className="flex-1 overflow-y-auto">
          {students.map(s => (
            <button
              key={s.uid}
              onClick={() => setSelectedStudent(s)}
              className={cn(
                "w-full p-4 flex items-center gap-3 transition-all hover:bg-slate-50",
                selectedStudent?.uid === s.uid ? "bg-blue-50 border-r-4 border-blue-600" : ""
              )}
            >
              <div className="w-10 h-10 bg-slate-200 rounded-full flex items-center justify-center font-bold text-slate-500">
                {s.name ? s.name[0] : '?'}
              </div>
              <div className="text-left">
                <p className="font-bold text-sm text-slate-900 truncate w-32">{s.name}</p>
                <p className="text-[10px] text-slate-500 truncate w-32">{s.email}</p>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Chat Area */}
      <div className="flex-1 flex flex-col">
        {selectedStudent ? (
          <>
            <div className="p-4 border-b border-slate-100 flex items-center gap-3 bg-white">
              <div className="w-10 h-10 bg-slate-200 rounded-full flex items-center justify-center font-bold text-slate-500">
                {selectedStudent.name ? selectedStudent.name[0] : '?'}
              </div>
              <div>
                <p className="font-bold text-slate-900">{selectedStudent.name}</p>
                <p className="text-xs text-slate-500">{selectedStudent.email}</p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/50">
              {chatHistory.map(m => (
                <div key={m.id} className={cn("flex", m.senderId === 'admin' ? "justify-end" : "justify-start")}>
                  <div className={cn(
                    "max-w-[80%] p-3 rounded-2xl text-sm shadow-sm",
                    m.senderId === 'admin' 
                      ? "bg-blue-600 text-white rounded-tr-none" 
                      : "bg-white text-slate-800 rounded-tl-none border border-slate-100"
                  )}>
                    {m.content}
                    <p className={cn("text-[10px] mt-1 opacity-70 text-right")}>
                      {format(toDateTime(m.createdAt), 'HH:mm')}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={sendMessage} className="p-4 bg-white border-t border-slate-100 flex gap-2">
              <input
                type="text"
                value={msg}
                onChange={(e) => setMsg(e.target.value)}
                placeholder="Nhập tin nhắn..."
                className="flex-1 bg-slate-100 border-none rounded-xl px-4 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
              />
              <button type="submit" className="p-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors">
                <Send className="w-5 h-5" />
              </button>
            </form>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-400">
            <MessageCircle className="w-16 h-16 mb-4 opacity-20" />
            <p>Chọn một học sinh để bắt đầu trò chuyện</p>
          </div>
        )}
      </div>
    </div>
  );
}

function StudentTuition({ profile, tuitions }: { profile: UserProfile, tuitions: TuitionRecord[] }) {
  const [showPayment, setShowPayment] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState<TuitionRecord | null>(null);
  const [loading, setLoading] = useState(false);

  const handlePay = (record: TuitionRecord) => {
    setSelectedRecord(record);
    setShowPayment(true);
  };

  const confirmPayment = async () => {
    if (!selectedRecord) return;
    setLoading(true);
    try {
      await updateDoc(doc(db, 'tuition', selectedRecord.id), {
        status: 'pending',
        paidAt: new Date().toISOString()
      });
      
      // Notify admin (email)
      const adminEmail = 'tgame1855@gmail.com';
      const html = await generateEmailContent('payment_alert', {
        studentName: profile.name,
        week: selectedRecord.week,
        year: selectedRecord.year,
        amount: selectedRecord.amount
      });
      await sendEmail(adminEmail, `[Học phí] Xác nhận thanh toán từ ${profile.name}`, html);

      // Notify admin (in-app notification)
      await addDoc(collection(db, 'notifications'), {
        title: 'Thông báo thanh toán',
        content: `Học sinh ${profile.name} đã báo hoàn thành học phí Tuần ${selectedRecord.week}. Vui lòng kiểm tra và duyệt.`,
        type: 'info',
        date: format(new Date(), 'yyyy-MM-dd'),
        createdAt: Timestamp.now(),
        targetUserId: 'admin'
      });

      setShowPayment(false);
    } catch (err) {
      console.error("Error confirming payment:", err);
    } finally {
      setLoading(false);
    }
  };

  const unpaidList = tuitions.filter(t => t.status !== 'paid');
  const paidHistory = tuitions.filter(t => t.status === 'paid').sort((a, b) => b.week - a.week);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Học phí hiện tại</h1>
        <p className="text-slate-500 text-sm mt-1">Các khoản học phí cần thanh toán hoặc đang chờ duyệt.</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
          {unpaidList.map(t => (
            <Card key={t.id} className="p-6">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="font-bold text-lg text-slate-900">Tuần {t.week} / {t.year}</h3>
                    <span className="text-[10px] text-slate-400 font-medium">
                      {format(toDateTime((t as any).createdAt), 'dd/MM/yyyy')}
                    </span>
                  </div>
                  <p className="text-2xl font-black text-blue-600">{t.amount.toLocaleString()}đ</p>
                </div>
                <div className={cn(
                  "px-3 py-1 rounded-full text-xs font-bold",
                  t.status === 'pending' ? "bg-amber-100 text-amber-600" : "bg-red-100 text-red-600"
                )}>
                  {t.status === 'pending' ? "Đang chờ duyệt" : "Chưa đóng"}
                </div>
              </div>
              {t.status === 'unpaid' && (
                <Button onClick={() => handlePay(t)} className="w-full flex items-center justify-center gap-2">
                  <CreditCard className="w-4 h-4" /> Thanh toán
                </Button>
              )}
              {t.status === 'pending' && (
                <div className="w-full py-2 bg-amber-50 text-amber-600 text-center rounded-xl text-sm font-bold border border-amber-100">
                  Đang chờ admin duyệt...
                </div>
              )}
            </Card>
          ))}
          {unpaidList.length === 0 && (
            <div className="col-span-full py-10 text-center bg-white rounded-3xl border border-dashed border-slate-200">
              <CheckCircle2 className="w-12 h-12 text-green-500 mx-auto mb-3 opacity-20" />
              <p className="text-slate-400 font-medium">Bạn đã hoàn thành tất cả học phí!</p>
            </div>
          )}
        </div>
      </div>

      <div>
        <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <ClipboardCheck className="w-5 h-5 text-blue-600" /> Lịch sử giao dịch
        </h2>
        <Card className="mt-4 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="bg-slate-50 border-b border-slate-100">
                <tr>
                  <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Nội dung</th>
                  <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Số tiền</th>
                  <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Ngày đóng</th>
                  <th className="px-6 py-4 text-xs font-bold text-slate-400 uppercase">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paidHistory.map(t => (
                  <tr key={t.id}>
                    <td className="px-6 py-4">
                      <p className="font-bold text-slate-900 text-sm">Học phí Tuần {t.week} / {t.year}</p>
                    </td>
                    <td className="px-6 py-4 text-sm font-bold text-slate-900">{t.amount.toLocaleString()}đ</td>
                    <td className="px-6 py-4 text-xs text-slate-500">
                      {t.paidAt ? format(toDateTime(t.paidAt), 'dd/MM/yyyy') : '-'}
                    </td>
                    <td className="px-6 py-4">
                      <span className="px-2 py-1 bg-green-100 text-green-600 rounded-full text-[10px] font-bold uppercase">Thành công</span>
                    </td>
                  </tr>
                ))}
                {paidHistory.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-6 py-10 text-center text-slate-400 text-sm italic">Chưa có lịch sử giao dịch.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Modal isOpen={showPayment} onClose={() => setShowPayment(false)} title="Thanh toán học phí">
        <div className="text-center space-y-6">
          <p className="text-slate-600">Vui lòng quét mã QR bên dưới để thanh toán học phí <b>Tuần {selectedRecord?.week}</b></p>
          <div className="bg-slate-50 p-4 rounded-3xl border border-slate-100">
            <img 
              src="https://sf-static.upanhlaylink.com/img/image_202603232704877676a98becd94d9759fb5925cc.jpg" 
              alt="Payment QR" 
              className="w-full max-w-[280px] mx-auto rounded-2xl shadow-md"
              referrerPolicy="no-referrer"
            />
          </div>
          <div className="text-left bg-blue-50 p-4 rounded-2xl border border-blue-100">
            <p className="text-xs text-blue-600 font-bold uppercase mb-1">Nội dung chuyển khoản:</p>
            <p className="font-mono text-sm font-bold text-blue-900">KHANHLE + {profile.name} + {profile.phone}</p>
          </div>
          <div className="flex flex-col gap-2">
            <Button 
              onClick={confirmPayment} 
              disabled={loading}
              className="w-full py-4 bg-green-600 hover:bg-green-700 flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  Đang xử lý...
                </>
              ) : (
                "Đã hoàn thành học phí"
              )}
            </Button>
            <Button variant="ghost" onClick={() => setShowPayment(false)} disabled={loading} className="w-full">Quay lại</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function StudentAttendance({ profile, attendance, schedules }: { profile: UserProfile, attendance: AttendanceRecord[], schedules: ScheduleSession[] }) {
  const [showCheckin, setShowCheckin] = useState(false);
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState<'present' | 'absent' | 'late'>('present');

  const today = format(new Date(), 'yyyy-MM-dd');
  const todaySchedule = schedules.find(s => s.date === today);
  const hasCheckedIn = attendance.some(a => a.date === today && (a.scheduleId === todaySchedule?.id || !a.scheduleId));

  const handleCheckin = async () => {
    if (status === 'absent' && !reason.trim()) {
      alert("Vui lòng nhập lý do vắng mặt.");
      return;
    }
    await addDoc(collection(db, 'attendance'), {
      studentId: profile.uid,
      scheduleId: todaySchedule?.id || '',
      date: today,
      status,
      reason: status === 'absent' ? reason : '',
      createdAt: Timestamp.now()
    });
    setShowCheckin(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-900">Điểm danh</h1>
        {!hasCheckedIn && (
          <Button onClick={() => setShowCheckin(true)} className="flex items-center gap-2">
            <CheckSquare className="w-5 h-5" /> Điểm danh hôm nay
          </Button>
        )}
      </div>

      <div className="space-y-3">
        {attendance.sort((a, b) => b.date.localeCompare(a.date)).map(a => (
          <Card key={a.id} className="p-4 flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className={cn(
                "w-10 h-10 rounded-xl flex items-center justify-center",
                a.status === 'present' ? "bg-green-100 text-green-600" : 
                a.status === 'late' ? "bg-amber-100 text-amber-600" : "bg-red-100 text-red-600"
              )}>
                {a.status === 'present' ? <CheckCircle2 className="w-6 h-6" /> : 
                 a.status === 'late' ? <Clock className="w-6 h-6" /> : <X className="w-6 h-6" />}
              </div>
              <div>
                <p className="font-bold text-slate-900">{format(toDateTime(a.date), 'dd/MM/yyyy')}</p>
                <p className="text-xs text-slate-500">
                  {a.status === 'present' ? "Có mặt" : 
                   a.status === 'late' ? "Đi muộn" : `Vắng mặt: ${a.reason}`}
                </p>
              </div>
            </div>
          </Card>
        ))}
        {attendance.length === 0 && <p className="text-center py-12 text-slate-400">Bạn chưa có dữ liệu điểm danh.</p>}
      </div>

      <Modal isOpen={showCheckin} onClose={() => setShowCheckin(false)} title="Điểm danh hôm nay">
        <div className="space-y-6">
          <div className="grid grid-cols-3 gap-3">
            <button 
              onClick={() => setStatus('present')}
              className={cn(
                "p-4 rounded-2xl border-2 transition-all flex flex-col items-center gap-2",
                status === 'present' ? "border-green-500 bg-green-50 text-green-600" : "border-slate-100 text-slate-400"
              )}
            >
              <CheckCircle2 className="w-8 h-8" />
              <span className="font-bold text-xs">Có mặt</span>
            </button>
            <button 
              onClick={() => setStatus('late')}
              className={cn(
                "p-4 rounded-2xl border-2 transition-all flex flex-col items-center gap-2",
                status === 'late' ? "border-amber-500 bg-amber-50 text-amber-600" : "border-slate-100 text-slate-400"
              )}
            >
              <Clock className="w-8 h-8" />
              <span className="font-bold text-xs">Đi muộn</span>
            </button>
            <button 
              onClick={() => setStatus('absent')}
              className={cn(
                "p-4 rounded-2xl border-2 transition-all flex flex-col items-center gap-2",
                status === 'absent' ? "border-red-500 bg-red-50 text-red-600" : "border-slate-100 text-slate-400"
              )}
            >
              <X className="w-8 h-8" />
              <span className="font-bold text-xs">Vắng mặt</span>
            </button>
          </div>

          {status === 'absent' && (
            <div className="space-y-2 animate-in slide-in-from-top-2 duration-200">
              <label className="text-sm font-bold text-slate-700">Lý do vắng mặt (bắt buộc):</label>
              <textarea 
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="Ví dụ: Em bị bệnh, bận việc gia đình..."
                rows={3}
              />
            </div>
          )}

          <Button onClick={handleCheckin} className="w-full py-4">Xác nhận điểm danh</Button>
        </div>
      </Modal>
    </div>
  );
}

function StudentGrades({ grades }: { grades: GradeRecord[] }) {
  const chartData = useMemo(() => {
    return grades.sort((a, b) => a.date.localeCompare(b.date)).map(g => ({
      name: format(toDateTime(g.date), 'dd/MM'),
      score: g.score,
      type: g.type
    }));
  }, [grades]);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Kết quả học tập</h1>
      
      {grades.length > 0 ? (
        <>
          <Card className="p-6 h-64">
            <h3 className="font-bold text-slate-900 mb-4">Biểu đồ tiến độ</h3>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 12}} />
                <YAxis domain={[0, 10]} axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 12}} />
                <Tooltip 
                  contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                />
                <Line type="monotone" dataKey="score" stroke="#2563eb" strokeWidth={3} dot={{ r: 6, fill: '#2563eb', strokeWidth: 2, stroke: '#fff' }} activeDot={{ r: 8 }} />
              </LineChart>
            </ResponsiveContainer>
          </Card>

          <div className="space-y-3">
            <h3 className="font-bold text-slate-900">Chi tiết điểm số</h3>
            {grades.map(g => (
              <Card key={g.id} className="p-4 flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className={cn(
                    "w-12 h-12 rounded-xl flex items-center justify-center font-black text-lg",
                    g.score >= 8 ? "bg-green-100 text-green-600" : 
                    g.score >= 5 ? "bg-blue-100 text-blue-600" : "bg-red-100 text-red-600"
                  )}>
                    {g.score}
                  </div>
                  <div>
                    <p className="font-bold text-slate-900">{g.subject}</p>
                    <p className="text-xs text-slate-500">
                      {g.type === '15p' ? 'Kiểm tra 15 phút' : g.type === '1tiet' ? 'Kiểm tra 1 tiết' : 'Thi học kỳ'} • {format(toDateTime(g.date), 'dd/MM/yyyy')}
                    </p>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </>
      ) : (
        <div className="text-center py-20 text-slate-400">
          <BarChart3 className="w-16 h-16 mx-auto mb-4 opacity-20" />
          <p>Chưa có dữ liệu điểm số.</p>
        </div>
      )}
    </div>
  );
}

function StudentAccount({ profile, onLogout }: { profile: UserProfile, onLogout: () => void }) {
  const [isEditingName, setIsEditingName] = useState(false);
  const [newName, setNewName] = useState(profile.name);
  const [saving, setSaving] = useState(false);

  const handleUpdateName = async () => {
    if (!newName.trim() || newName === profile.name) {
      setIsEditingName(false);
      return;
    }
    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', profile.uid), {
        name: newName.trim()
      });
      setIsEditingName(false);
    } catch (err) {
      console.error("Error updating name:", err);
      alert("Không thể cập nhật tên. Vui lòng thử lại.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">Tài khoản</h1>
      <Card className="p-8 text-center">
        <div className="w-24 h-24 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4 border-4 border-white shadow-sm">
          <UserIcon className="w-12 h-12 text-blue-600" />
        </div>
        
        {isEditingName ? (
          <div className="max-w-xs mx-auto space-y-3">
            <input 
              type="text" 
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="w-full p-3 bg-slate-50 border border-slate-200 rounded-2xl text-center font-bold text-lg outline-none focus:ring-2 focus:ring-blue-500"
              autoFocus
            />
            <div className="flex gap-2">
              <Button onClick={handleUpdateName} disabled={saving} className="flex-1 py-2 text-sm">
                {saving ? "Đang lưu..." : "Lưu"}
              </Button>
              <Button variant="secondary" onClick={() => { setIsEditingName(false); setNewName(profile.name); }} disabled={saving} className="flex-1 py-2 text-sm">
                Hủy
              </Button>
            </div>
          </div>
        ) : (
          <>
            <h2 className="text-2xl font-bold text-slate-900">{profile.name}</h2>
            <p className="text-slate-500">{profile.email}</p>
          </>
        )}

        <div className="mt-6 flex justify-center gap-4">
          <div className="text-center px-6 py-2 bg-slate-50 rounded-2xl border border-slate-100">
            <p className="text-xs text-slate-400 font-bold uppercase">Lớp</p>
            <p className="font-bold text-slate-900">{profile.classId || 'Chưa gán'}</p>
          </div>
          <div className="text-center px-6 py-2 bg-slate-50 rounded-2xl border border-slate-100">
            <p className="text-xs text-slate-400 font-bold uppercase">SĐT</p>
            <p className="font-bold text-slate-900">{profile.phone || 'Chưa cập nhật'}</p>
          </div>
        </div>
      </Card>

      <div className="space-y-3">
        <Button variant="outline" onClick={() => setIsEditingName(true)} className="w-full py-4 flex items-center justify-between">
          <span className="flex items-center gap-3"><Settings className="w-5 h-5 text-slate-400" /> Cài đặt tài khoản (Đổi tên)</span>
          <ChevronRight className="w-5 h-5 text-slate-300" />
        </Button>
        <Button variant="outline" className="w-full py-4 flex items-center justify-between">
          <span className="flex items-center gap-3"><Bell className="w-5 h-5 text-slate-400" /> Cài đặt thông báo</span>
          <ChevronRight className="w-5 h-5 text-slate-300" />
        </Button>
        <Button variant="danger" onClick={onLogout} className="w-full py-4 flex items-center justify-center gap-2">
          <LogOut className="w-5 h-5" /> Đăng xuất
        </Button>
      </div>
    </div>
  );
}

// --- Admin Pages ---

function AdminModals({ 
  activeModal, 
  setActiveModal, 
  students, 
  classes,
  filterClass,
  onAddGrade,
  onAddSchedule,
  onAddTuition,
  onAddAttendance,
  onAddNotification
}: { 
  activeModal: string | null, 
  setActiveModal: (m: string | null) => void, 
  students: UserProfile[], 
  classes: ClassInfo[],
  filterClass: string,
  onAddGrade: (data: any) => Promise<void>,
  onAddSchedule: (data: any) => Promise<void>,
  onAddTuition: (data: any) => Promise<void>,
  onAddAttendance: (data: any) => Promise<void>,
  onAddNotification: (data: any) => Promise<void>
}) {
  if (!activeModal) return null;

  const [formData, setFormData] = useState<any>(
    activeModal === 'schedule' && filterClass ? { classId: filterClass } : {}
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      switch (activeModal) {
        case 'grade': await onAddGrade(formData); break;
        case 'schedule': await onAddSchedule(formData); break;
        case 'tuition': await onAddTuition(formData); break;
        case 'attendance': await onAddAttendance(formData); break;
        case 'notification': await onAddNotification(formData); break;
      }
      setActiveModal(null);
      setFormData({});
    } catch (err: any) {
      console.error("Error submitting form:", err);
      setError(err.message || "Đã có lỗi xảy ra khi gửi biểu mẫu.");
    } finally {
      setLoading(false);
    }
  };

  const renderForm = () => {
    switch (activeModal) {
      case 'grade': return (
        <>
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Học sinh</label>
              <select 
                required
                className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                onChange={e => setFormData({...formData, studentId: e.target.value})}
              >
                <option value="">Chọn học sinh</option>
                {students.map(s => <option key={s.uid} value={s.uid}>{s.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Môn học</label>
                <input 
                  required
                  type="text" 
                  placeholder="Toán, Văn..."
                  className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                  onChange={e => setFormData({...formData, subject: e.target.value})}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Điểm số</label>
                <input 
                  required
                  type="number" 
                  step="0.1"
                  min="0"
                  max="10"
                  placeholder="0.0"
                  className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                  onChange={e => setFormData({...formData, score: parseFloat(e.target.value)})}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Loại kiểm tra</label>
              <select 
                required
                className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                onChange={e => setFormData({...formData, type: e.target.value})}
              >
                <option value="">Chọn loại</option>
                <option value="15p">Kiểm tra 15 phút</option>
                <option value="1tiet">Kiểm tra 1 tiết</option>
                <option value="thi">Thi học kỳ</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Ngày</label>
              <input 
                required
                type="date" 
                className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                onChange={e => setFormData({...formData, date: e.target.value})}
              />
            </div>
          </div>
        </>
      );
      case 'schedule': return (
        <>
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Lớp học</label>
              <select 
                required
                value={formData.classId || ''}
                className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                onChange={e => setFormData({...formData, classId: e.target.value})}
              >
                <option value="">Chọn lớp</option>
                <option value="Lớp A">Lớp A</option>
                <option value="Lớp B">Lớp B</option>
                {classes.filter(c => c.name !== 'Lớp A' && c.name !== 'Lớp B').map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Ngày</label>
                <input 
                  required
                  type="date" 
                  className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                  onChange={e => setFormData({...formData, date: e.target.value})}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Bắt đầu</label>
                <input 
                  required
                  type="time" 
                  className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                  onChange={e => setFormData({...formData, startTime: e.target.value})}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Kết thúc</label>
                <input 
                  required
                  type="time" 
                  className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                  onChange={e => setFormData({...formData, endTime: e.target.value})}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Môn học</label>
              <input 
                required
                type="text" 
                placeholder="Toán, Văn..."
                className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                onChange={e => setFormData({...formData, subject: e.target.value})}
              />
            </div>
          </div>
        </>
      );
      case 'tuition': return (
        <>
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Học sinh</label>
              <select 
                required
                className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                onChange={e => setFormData({...formData, studentId: e.target.value})}
              >
                <option value="">Chọn học sinh</option>
                {students.map(s => <option key={s.uid} value={s.uid}>{s.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Tuần</label>
                <input 
                  required
                  type="number" 
                  min="1"
                  max="52"
                  placeholder="Tuần"
                  className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                  onChange={e => setFormData({...formData, week: parseInt(e.target.value)})}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Năm</label>
                <input 
                  required
                  type="number" 
                  min="2024"
                  defaultValue={new Date().getFullYear()}
                  className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                  onChange={e => setFormData({...formData, year: parseInt(e.target.value)})}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Số tiền</label>
              <input 
                required
                type="number" 
                placeholder="VNĐ"
                className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                onChange={e => setFormData({...formData, amount: parseInt(e.target.value)})}
              />
            </div>
          </div>
        </>
      );
      case 'attendance': return (
        <>
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Học sinh</label>
              <select 
                required
                className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                onChange={e => setFormData({...formData, studentId: e.target.value})}
              >
                <option value="">Chọn học sinh</option>
                {students.map(s => <option key={s.uid} value={s.uid}>{s.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Ngày</label>
                <input 
                  required
                  type="date" 
                  className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                  onChange={e => setFormData({...formData, date: e.target.value})}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Trạng thái</label>
                <select 
                  required
                  className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                  onChange={e => setFormData({...formData, status: e.target.value})}
                >
                  <option value="">Chọn trạng thái</option>
                  <option value="present">Có mặt</option>
                  <option value="absent">Vắng mặt</option>
                  <option value="late">Đi muộn</option>
                </select>
              </div>
            </div>
          </div>
        </>
      );
      case 'notification': return (
        <>
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Tiêu đề</label>
              <input 
                required
                type="text" 
                placeholder="Tiêu đề thông báo"
                className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                onChange={e => setFormData({...formData, title: e.target.value})}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Nội dung</label>
              <textarea 
                required
                rows={3}
                placeholder="Nội dung chi tiết..."
                className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none resize-none"
                onChange={e => setFormData({...formData, content: e.target.value})}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Loại</label>
                <select 
                  required
                  className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                  onChange={e => setFormData({...formData, type: e.target.value})}
                >
                  <option value="info">Thông tin</option>
                  <option value="warning">Cảnh báo</option>
                  <option value="success">Thành công</option>
                  <option value="important">Quan trọng</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Đối tượng (Lớp)</label>
                <select 
                  className="w-full p-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                  onChange={e => setFormData({...formData, classId: e.target.value})}
                >
                  <option value="">Tất cả các lớp</option>
                  <option value="Lớp A">Lớp A</option>
                  <option value="Lớp B">Lớp B</option>
                  {classes.filter(c => c.name !== 'Lớp A' && c.name !== 'Lớp B').map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            </div>
          </div>
        </>
      );
      default: return null;
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden"
      >
        <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <h2 className="font-black text-slate-900 uppercase tracking-tight">
            {activeModal === 'grade' && 'Nhập điểm mới'}
            {activeModal === 'schedule' && 'Thêm lịch học'}
            {activeModal === 'tuition' && 'Tạo hóa đơn học phí'}
            {activeModal === 'attendance' && 'Điểm danh học sinh'}
            {activeModal === 'notification' && 'Gửi thông báo'}
          </h2>
          <button onClick={() => setActiveModal(null)} className="p-2 hover:bg-slate-200 rounded-full transition-colors">
            <X className="w-5 h-5 text-slate-500" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {error && (
            <div className="p-4 bg-red-50 border border-red-100 rounded-2xl text-red-600 text-sm font-medium flex items-center gap-2">
              <AlertCircle className="w-5 h-5 flex-shrink-0" />
              {error}
            </div>
          )}
          {renderForm()}
          <div className="flex gap-3 pt-2">
            <Button 
              type="button" 
              variant="ghost" 
              className="flex-1" 
              onClick={() => setActiveModal(null)}
            >
              Hủy
            </Button>
            <Button 
              type="submit" 
              variant="primary" 
              className="flex-1"
              disabled={loading}
            >
              {loading ? 'Đang lưu...' : 'Lưu dữ liệu'}
            </Button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

