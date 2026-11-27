import React, { useState, useMemo } from 'react';
import {
  Users,
  GraduationCap,
  Search,
  Plus,
  Download,
  Printer,
  Edit3,
  Trash2,
  Phone,
  Mail,
  FlaskConical,
  Wrench,
  CheckCircle2,
  AlertTriangle,
  X,
  FileSpreadsheet,
  Clock,
  Filter,
  Eye,
  ShieldCheck,
  Upload,
  AlertCircle,
  Check,
  Fingerprint,
} from 'lucide-react';
import { useLab } from '../context/LabContext';
import { Teacher, TeacherSubject, Student, BorrowRecord } from '../types';
import { formatDate } from '../utils/dateUtils';

export const TEACHER_SUBJECT_OPTIONS = [
  'PAI',
  'Bahasa Indonesia',
  'Matematika',
  'Fisika',
  'Kimia',
  'Biologi',
  'Sosiologi',
  'Ekonomi',
  'Sejarah',
  'Geografi',
  'Bahasa Inggris',
  'PJOK',
  'Informatika',
] as const;

export const STUDENT_CLASS_OPTIONS = [
  '10 Abu Bakar',
  '10 Umar',
  '10 Utsman',
  '10 Ali',
  '11 MIPA 1',
  '11 MIPA 2',
  '11 MIPA 3',
  '11 IPS',
  '12 MIPA 1',
  '12 MIPA 2',
  '12 MIPA 3',
  '12 IPS',
] as const;

// Helper parsing baris dengan pemisah koma/titik-koma (jika paste berupa CSV)
function parseDelimitedLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

interface ParsedExcelStudent {
  nomor: string;
  nis: string;
  name: string;
}

// Parser tabel hasil copy-paste dari Excel (kolom: Nomor, NIS, Nama)
function parseExcelStudentRows(rawText: string): ParsedExcelStudent[] {
  let cleanText = rawText || '';
  if (cleanText.charCodeAt(0) === 0xfeff) {
    cleanText = cleanText.slice(1);
  }

  const lines = cleanText
    .split(/\r\n|\n|\r/)
    .map((line) => line.replace(/\u00a0/g, ' ').trimEnd())
    .filter((line) => line.trim().length > 0);

  if (lines.length === 0) return [];

  const splitRow = (line: string): string[] => {
    if (line.includes('\t')) {
      return line.split('\t').map((cell) => cell.trim().replace(/^["']|["']$/g, ''));
    }
    if (line.includes(';')) {
      return parseDelimitedLine(line, ';').map((cell) => cell.replace(/^["']|["']$/g, ''));
    }
    if (line.includes(',')) {
      return parseDelimitedLine(line, ',').map((cell) => cell.replace(/^["']|["']$/g, ''));
    }
    return line
      .trim()
      .split(/\s{2,}/)
      .map((cell) => cell.trim().replace(/^["']|["']$/g, ''));
  };

  const rows = lines.map(splitRow).filter((cols) => cols.some((c) => c.trim() !== ''));
  if (rows.length === 0) return [];

  const firstRowNormalized = rows[0].map((c) => c.toLowerCase().trim());
  const hasHeader = firstRowNormalized.some(
    (h) =>
      h === 'no' ||
      h === 'no.' ||
      h === 'nomor' ||
      h === '#' ||
      h.includes('nis') ||
      h.includes('nama')
  );

  let nomorIdx = 0;
  let nisIdx = 1;
  let nameIdx = 2;

  if (hasHeader) {
    firstRowNormalized.forEach((h, idx) => {
      if (h === 'no' || h === 'no.' || h === 'nomor' || h === '#') {
        nomorIdx = idx;
      } else if (h.includes('nis') || h.includes('nomor induk')) {
        nisIdx = idx;
      } else if (h.includes('nama') || h.includes('siswa') || h.includes('murid')) {
        nameIdx = idx;
      }
    });
  }

  const dataRows = hasHeader ? rows.slice(1) : rows;
  const parsed: ParsedExcelStudent[] = [];

  dataRows.forEach((cols, index) => {
    const cleanCols = cols.map((c) => c.trim());
    let nomor = '';
    let nis = '';
    let name = '';

    if (cleanCols.length >= 3) {
      nomor = cleanCols[nomorIdx] ?? '';
      nis = cleanCols[nisIdx] ?? '';
      name = cleanCols[nameIdx] ?? '';
    } else if (cleanCols.length === 2) {
      // Fallback bila pengguna menyalin 2 kolom (NIS, Nama)
      nomor = String(index + 1);
      nis = cleanCols[0] ?? '';
      name = cleanCols[1] ?? '';
    }

    if (!name) return;

    parsed.push({
      nomor: nomor || String(parsed.length + 1),
      nis: nis || '-',
      name,
    });
  });

  return parsed;
}

export const DatabaseGuruMuridView: React.FC = () => {
  const {
    teachers,
    addTeacher,
    updateTeacher,
    deleteTeacher,
    students,
    addStudent,
    addStudentsBatch,
    updateStudent,
    deleteStudent,
    studentClasses,
    addStudentClass,
    renameStudentClass,
    deleteStudentClass,
    borrows,
    visits,
  } = useLab();

  // Combined ordered list of classes from persistent settings + any unique classes found in student records
  const availableClasses = useMemo(() => {
    const result: string[] = [...studentClasses];
    const seenLower = new Set(studentClasses.map((c) => c.trim().toLowerCase()));
    students.forEach((s) => {
      const cls = (s.classGroup || '').trim();
      if (cls && !seenLower.has(cls.toLowerCase())) {
        seenLower.add(cls.toLowerCase());
        result.push(cls);
      }
    });
    return result;
  }, [studentClasses, students]);

  const [activeTab, setActiveTab] = useState<'guru' | 'murid'>('guru');

  // Search & Filter States for Guru
  const [teacherSearch, setTeacherSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [teacherStatusFilter, setTeacherStatusFilter] = useState<string>('all');

  // Search & Filter States for Murid
  const [studentSearch, setStudentSearch] = useState('');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [studentBorrowFilter, setStudentBorrowFilter] = useState<string>('all');

  // Modal States
  const [isTeacherModalOpen, setIsTeacherModalOpen] = useState(false);
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);

  const [isStudentModalOpen, setIsStudentModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);

  // Class management modal states
  const [isAddClassModalOpen, setIsAddClassModalOpen] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [addClassError, setAddClassError] = useState('');
  const [isAddingClass, setIsAddingClass] = useState(false);

  const [isEditClassModalOpen, setIsEditClassModalOpen] = useState(false);
  const [classToEdit, setClassToEdit] = useState('');
  const [editedClassName, setEditedClassName] = useState('');
  const [editClassError, setEditClassError] = useState('');
  const [isEditingClass, setIsEditingClass] = useState(false);

  const [isDeleteClassModalOpen, setIsDeleteClassModalOpen] = useState(false);
  const [classToDelete, setClassToDelete] = useState('');
  const [deleteClassError, setDeleteClassError] = useState('');
  const [isDeletingClass, setIsDeletingClass] = useState(false);

  // Student active borrows inspect modal
  const [inspectStudentBorrows, setInspectStudentBorrows] = useState<{
    student: Student;
    activeBorrows: BorrowRecord[];
  } | null>(null);

  // Import Murid (Copy-Paste Excel) States
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [excelPasteText, setExcelPasteText] = useState('');
  const [parsedExcelStudents, setParsedExcelStudents] = useState<ParsedExcelStudent[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState('');
  const [importSuccessMessage, setImportSuccessMessage] = useState('');

  // Form states for Teacher
  const [teacherName, setTeacherName] = useState('');
  const [teacherNip, setTeacherNip] = useState('');
  const [teacherSubject, setTeacherSubject] = useState<Teacher['subject']>('Kimia');
  const [teacherEmail, setTeacherEmail] = useState('');
  const [teacherPhone, setTeacherPhone] = useState('');
  const [teacherStatus, setTeacherStatus] = useState<Teacher['status']>('Aktif');
  const [teacherNotes, setTeacherNotes] = useState('');

  // Form states for Student
  const [studentName, setStudentName] = useState('');
  const [studentNis, setStudentNis] = useState('');
  const [studentClass, setStudentClass] = useState<string>(STUDENT_CLASS_OPTIONS[0]);
  const [studentNomor, setStudentNomor] = useState('');
  const [studentStatus, setStudentStatus] = useState<Student['status']>('Aktif');

  // Helper for student active borrows
  const getStudentActiveBorrows = (studentNameStr: string) => {
    return borrows.filter(
      (b) =>
        b.borrowerName.toLowerCase().trim() === studentNameStr.toLowerCase().trim() &&
        b.status === 'Dipinjam'
    );
  };

  // Helper for teacher active borrows
  const getTeacherActiveBorrows = (teacherNameStr: string) => {
    return borrows.filter(
      (b) =>
        b.borrowerName.toLowerCase().trim() === teacherNameStr.toLowerCase().trim() &&
        b.status === 'Dipinjam'
    );
  };



  // Helper for teacher visits count
  const getTeacherVisitsCount = (tName: string) => {
    return visits.filter(
      (v) => v.teacherName.toLowerCase().includes(tName.toLowerCase())
    ).length;
  };

  // Filtered teachers
  const filteredTeachers = teachers.filter((t) => {
    const matchesSearch =
      t.name.toLowerCase().includes(teacherSearch.toLowerCase()) ||
      t.subject.toLowerCase().includes(teacherSearch.toLowerCase()) ||
      (t.notes && t.notes.toLowerCase().includes(teacherSearch.toLowerCase())) ||
      t.nip.toLowerCase().includes(teacherSearch.toLowerCase());
    const matchesSubject = subjectFilter === 'all' || t.subject === subjectFilter;
    const matchesStatus = teacherStatusFilter === 'all' || t.status === teacherStatusFilter;
    return matchesSearch && matchesSubject && matchesStatus;
  });

  // Filtered & sorted students
  const filteredStudents = students
    .filter((s) => {
      const matchesSearch =
        s.name.toLowerCase().includes(studentSearch.toLowerCase()) ||
        s.nis.toLowerCase().includes(studentSearch.toLowerCase()) ||
        (s.nisn ? s.nisn.toLowerCase().includes(studentSearch.toLowerCase()) : false) ||
        s.classGroup.toLowerCase().includes(studentSearch.toLowerCase());

      const matchesClass =
        classFilter === 'all'
          ? true
          : s.classGroup.trim().toLowerCase() === classFilter.trim().toLowerCase();

      const activeBorrows = getStudentActiveBorrows(s.name);
      const matchesBorrow =
        studentBorrowFilter === 'all'
          ? true
          : studentBorrowFilter === 'borrowing'
          ? activeBorrows.length > 0
          : activeBorrows.length === 0;

      return matchesSearch && matchesClass && matchesBorrow;
    })
    .sort((a, b) => {
      if (classFilter === 'all') {
        return a.name.trim().localeCompare(b.name.trim(), 'id', { sensitivity: 'base' });
      }
      const hasNumA = typeof a.nomor === 'number' && !isNaN(a.nomor);
      const hasNumB = typeof b.nomor === 'number' && !isNaN(b.nomor);
      if (hasNumA && hasNumB) {
        if ((a.nomor as number) !== (b.nomor as number)) {
          return (a.nomor as number) - (b.nomor as number);
        }
      } else if (hasNumA) {
        return -1;
      } else if (hasNumB) {
        return 1;
      }
      return a.name.trim().localeCompare(b.name.trim(), 'id', { sensitivity: 'base' });
    });

  // Open Teacher Modal
  const openAddTeacherModal = () => {
    setEditingTeacher(null);
    setTeacherName('');
    setTeacherNip('');
    setTeacherSubject('Kimia');
    setTeacherEmail('');
    setTeacherPhone('');
    setTeacherStatus('Aktif');
    setTeacherNotes('');
    setIsTeacherModalOpen(true);
  };

  const openEditTeacherModal = (teacher: Teacher) => {
    setEditingTeacher(teacher);
    setTeacherName(teacher.name);
    setTeacherNip(teacher.nip);
    setTeacherSubject(teacher.subject);
    setTeacherEmail(teacher.email);
    setTeacherPhone(teacher.phone);
    setTeacherStatus(teacher.status);
    setTeacherNotes(teacher.notes || '');
    setIsTeacherModalOpen(true);
  };

  const handleTeacherSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherName.trim()) {
      alert('Mohon isi nama lengkap guru.');
      return;
    }

    const finalNip = teacherNip.trim() || `199${Math.floor(10000000000000 + Math.random() * 90000000000000)}`;

    if (editingTeacher) {
      await updateTeacher(editingTeacher.id, {
        name: teacherName.trim(),
        nip: finalNip,
        subject: teacherSubject,
        email: teacherEmail,
        phone: teacherPhone,
        status: teacherStatus,
        notes: teacherNotes.trim(),
      });
    } else {
      await addTeacher({
        name: teacherName.trim(),
        nip: finalNip,
        subject: teacherSubject,
        email: teacherEmail || `${finalNip}@assyifa.sch.id`,
        phone: teacherPhone || '0812-XXXX-XXXX',
        status: teacherStatus,
        notes: teacherNotes.trim(),
        totalVisits: 0,
        totalBorrow: 0,
      });
    }
    setIsTeacherModalOpen(false);
  };

  const getNextClassNomor = (targetClass: string) => {
    const classStudents = students.filter(
      (s) => s.classGroup.trim().toLowerCase() === targetClass.trim().toLowerCase()
    );
    const maxNo = classStudents.reduce(
      (max, s) => (typeof s.nomor === 'number' && s.nomor > max ? s.nomor : max),
      0
    );
    return maxNo > 0 ? maxNo + 1 : classStudents.length + 1;
  };

  // Open Student Modal
  const openAddStudentModal = () => {
    const targetCls =
      classFilter !== 'all' ? classFilter : availableClasses[0] || STUDENT_CLASS_OPTIONS[0];
    setEditingStudent(null);
    setStudentName('');
    setStudentNis('');
    setStudentClass(targetCls);
    setStudentNomor(String(getNextClassNomor(targetCls)));
    setStudentStatus('Aktif');
    setIsStudentModalOpen(true);
  };

  const openEditStudentModal = (student: Student) => {
    setEditingStudent(student);
    setStudentName(student.name);
    setStudentNis(student.nis);
    setStudentClass(student.classGroup || availableClasses[0] || STUDENT_CLASS_OPTIONS[0]);
    setStudentNomor(student.nomor !== undefined ? String(student.nomor) : '');
    setStudentStatus(student.status);
    setIsStudentModalOpen(true);
  };

  // Class Management Handlers
  const openAddClassModal = () => {
    setNewClassName('');
    setAddClassError('');
    setIsAddClassModalOpen(true);
  };

  const handleAddClassSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newClassName.trim();
    if (!trimmed) {
      setAddClassError('Nama kelas tidak boleh kosong.');
      return;
    }
    const exists = availableClasses.some(
      (c) => c.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) {
      setAddClassError(`Kelas "${trimmed}" sudah ada dalam daftar.`);
      return;
    }

    setIsAddingClass(true);
    try {
      const ok = await addStudentClass(trimmed);
      if (ok) {
        setClassFilter(trimmed);
        setIsAddClassModalOpen(false);
        setNewClassName('');
      } else {
        setAddClassError('Gagal menambahkan kelas. Pastikan nama kelas belum terdaftar.');
      }
    } finally {
      setIsAddingClass(false);
    }
  };

  const openEditClassModal = () => {
    const defaultTarget =
      classFilter !== 'all' ? classFilter : availableClasses[0] || '';
    setClassToEdit(defaultTarget);
    setEditedClassName(defaultTarget);
    setEditClassError('');
    setIsEditClassModalOpen(true);
  };

  const handleEditClassSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = editedClassName.trim();
    if (!classToEdit) return;
    if (!trimmed) {
      setEditClassError('Nama kelas baru tidak boleh kosong.');
      return;
    }
    const oldLower = classToEdit.trim().toLowerCase();
    const newLower = trimmed.toLowerCase();
    const duplicateOther = availableClasses.some(
      (c) => c.trim().toLowerCase() === newLower && c.trim().toLowerCase() !== oldLower
    );
    if (duplicateOther) {
      setEditClassError(`Kelas "${trimmed}" sudah ada dalam daftar.`);
      return;
    }

    if (classToEdit.trim() === trimmed) {
      setIsEditClassModalOpen(false);
      return;
    }

    setIsEditingClass(true);
    try {
      const ok = await renameStudentClass(classToEdit, trimmed);
      if (ok) {
        if (classFilter.trim().toLowerCase() === oldLower) {
          setClassFilter(trimmed);
        }
        setIsEditClassModalOpen(false);
        setClassToEdit('');
        setEditedClassName('');
      } else {
        setEditClassError('Gagal mengubah nama kelas. Periksa nama kelas yang dimasukkan.');
      }
    } finally {
      setIsEditingClass(false);
    }
  };

  const openDeleteClassModal = () => {
    const defaultTarget =
      classFilter !== 'all'
        ? classFilter
        : availableClasses[0] || '';
    setClassToDelete(defaultTarget);
    setDeleteClassError('');
    setIsDeleteClassModalOpen(true);
  };

  const handleConfirmDeleteClass = async () => {
    if (!classToDelete) return;
    setIsDeletingClass(true);
    setDeleteClassError('');
    try {
      await deleteStudentClass(classToDelete);
      if (classFilter.trim().toLowerCase() === classToDelete.trim().toLowerCase()) {
        setClassFilter('all');
      }
      setIsDeleteClassModalOpen(false);
      setClassToDelete('');
    } catch (err: any) {
      setDeleteClassError(
        `Gagal menghapus kelas dari database: ${err?.message || 'Periksa izin Firestore Anda.'}`
      );
    } finally {
      setIsDeletingClass(false);
    }
  };

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentName.trim()) {
      alert('Mohon isi nama lengkap siswa.');
      return;
    }

    const finalNis = studentNis.trim() || `${Math.floor(212210000 + Math.random() * 90000)}`;
    const parsedNomor = parseInt(studentNomor.trim(), 10);
    const resolvedNomor =
      !isNaN(parsedNomor) && parsedNomor > 0
        ? parsedNomor
        : editingStudent
        ? editingStudent.nomor
        : getNextClassNomor(studentClass.trim());

    if (editingStudent) {
      await updateStudent(editingStudent.id, {
        name: studentName.trim(),
        nis: finalNis,
        classGroup: studentClass.trim(),
        nomor: resolvedNomor,
        gender: editingStudent.gender || 'L',
        status: studentStatus,
        roomLoanStatus: editingStudent.roomLoanStatus || 'Bebas',
        roomLoanDetail: editingStudent.roomLoanDetail || '',
      });
    } else {
      await addStudent({
        name: studentName.trim(),
        nis: finalNis,
        classGroup: studentClass.trim(),
        nomor: resolvedNomor,
        gender: 'L',
        status: studentStatus,
        roomLoanStatus: 'Bebas',
        roomLoanDetail: '',
        fingerprintStatus: 'belum input',
      });
    }
    setIsStudentModalOpen(false);
  };

  // Export CSV
  const exportTeachersCSV = () => {
    const headers = ['No', 'Nama Lengkap', 'Mata Pelajaran', 'Catatan Tambahan'];
    const rows = filteredTeachers.map((t, idx) => [
      idx + 1,
      `"${t.name}"`,
      `"${t.subject}"`,
      `"${t.notes || '-'}"`,
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Database_Guru_IPA_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const exportStudentsCSV = () => {
    const headers = [
      'No',
      'Nama Siswa',
      'NIS',
      'Kelas',
      'Jenis Kelamin',
      'Status Siswa',
    ];
    const rows = filteredStudents.map((s, idx) => {
      return [
        idx + 1,
        `"${s.name}"`,
        `"${s.nis}"`,
        `"${s.classGroup}"`,
        s.gender,
        `"${s.status || 'Aktif'}"`,
      ];
    });
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Database_Murid_Sains_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const canImportStudents = activeTab === 'murid' && classFilter !== 'all';

  const openImportStudentsModal = () => {
    if (!canImportStudents) return;
    setExcelPasteText('');
    setParsedExcelStudents([]);
    setImportError('');
    setImportSuccessMessage('');
    setIsImportModalOpen(true);
  };

  const handleExcelPasteChange = (value: string) => {
    setExcelPasteText(value);
    setImportError('');
    setImportSuccessMessage('');

    if (!value.trim()) {
      setParsedExcelStudents([]);
      return;
    }

    const parsed = parseExcelStudentRows(value);
    setParsedExcelStudents(parsed);
    if (parsed.length === 0) {
      setImportError(
        'Format data belum terbaca. Pastikan Anda menyalin tabel dari Excel dengan urutan kolom: Nomor, NIS, Nama.'
      );
    }
  };

  // Execute batch import of students into the selected classFilter
  const handleExecuteImport = async () => {
    if (classFilter === 'all') {
      setImportError('Pilih kelas terlebih dahulu pada Filter Kelas (bukan Semua Kelas).');
      return;
    }
    if (parsedExcelStudents.length === 0) {
      setImportError('Tidak ada data murid valid yang siap diimpor.');
      return;
    }

    setIsImporting(true);
    setImportError('');
    setImportSuccessMessage('');
    try {
      if (
        !studentClasses.some(
          (c) => c.trim().toLowerCase() === classFilter.trim().toLowerCase()
        )
      ) {
        await addStudentClass(classFilter);
      }

      const payload: Omit<Student, 'id'>[] = parsedExcelStudents.map((s, idx) => {
        const parsedNo = parseInt(String(s.nomor).replace(/[^\d]/g, ''), 10);
        return {
          nomor: !isNaN(parsedNo) && parsedNo > 0 ? parsedNo : idx + 1,
          name: s.name,
          nis: s.nis,
          classGroup: classFilter,
          gender: 'L',
          status: 'Aktif',
          roomLoanStatus: 'Bebas',
          roomLoanDetail: '',
          fingerprintStatus: 'belum input',
        };
      });

      const count = await addStudentsBatch(payload);
      setImportSuccessMessage(
        `Sukses mengimpor ${count} data murid ke kelas ${classFilter}!`
      );
      setExcelPasteText('');
      setParsedExcelStudents([]);
      setTimeout(() => {
        setIsImportModalOpen(false);
        setImportSuccessMessage('');
      }, 1400);
    } catch (err: any) {
      setImportError(`Gagal menyimpan ke database: ${err?.message || err}`);
    } finally {
      setIsImporting(false);
    }
  };

  // Color helpers
  const getSubjectColorBadge = (subject: Teacher['subject']) => {
    switch (subject) {
      case 'Kimia':
        return 'bg-purple-100 text-purple-700 border-purple-200';
      case 'Fisika':
        return 'bg-blue-100 text-blue-700 border-blue-200';
      case 'Biologi':
        return 'bg-emerald-100 text-emerald-700 border-emerald-200';
      case 'IPA Terpadu':
        return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'PAI':
        return 'bg-teal-100 text-teal-800 border-teal-200';
      case 'Bahasa Indonesia':
      case 'Bahasa Inggris':
        return 'bg-rose-100 text-rose-700 border-rose-200';
      case 'Matematika':
        return 'bg-cyan-100 text-cyan-800 border-cyan-200';
      case 'Informatika':
        return 'bg-indigo-100 text-indigo-700 border-indigo-200';
      case 'Sosiologi':
      case 'Geografi':
        return 'bg-orange-100 text-orange-800 border-orange-200';
      case 'Ekonomi':
      case 'Sejarah':
        return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'PJOK':
        return 'bg-lime-100 text-lime-800 border-lime-200';
      default:
        return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Top Banner / Heading */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200/80">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 mb-1">
            <ShieldCheck className="w-4 h-4" />
            <span>MODUL KHUSUS LABORAN (ADMIN)</span>
          </div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
            Database Guru & Murid
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Data terpadu pengajar IPA dan siswa praktikan Laboratorium IPA SMAIT As-Syifa.
          </p>
        </div>

        {/* Global Export, Import & Print Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!canImportStudents}
            onClick={openImportStudentsModal}
            title={
              activeTab !== 'murid'
                ? 'Buka tab Data Murid / Siswa dan pilih satu kelas untuk mengaktifkan Import Murid'
                : classFilter === 'all'
                ? 'Pilih kelas terlebih dahulu pada Filter Kelas (bukan Semua Kelas)'
                : `Import data murid dari Excel ke kelas ${classFilter}`
            }
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border rounded-xl shadow-2xs transition-all ${
              canImportStudents
                ? 'text-blue-700 bg-blue-50 border-blue-200 hover:bg-blue-100 cursor-pointer'
                : 'text-slate-400 bg-slate-100 border-slate-200 cursor-not-allowed opacity-75'
            }`}
          >
            <Upload className={`w-3.5 h-3.5 ${canImportStudents ? 'text-blue-600' : 'text-slate-400'}`} />
            <span>Import Murid</span>
          </button>
          <button
            type="button"
            onClick={activeTab === 'guru' ? exportTeachersCSV : exportStudentsCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 shadow-2xs transition-all cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 shadow-2xs transition-all"
          >
            <Printer className="w-3.5 h-3.5 text-slate-500" />
            <span>Cetak / Print</span>
          </button>
          <button
            type="button"
            onClick={activeTab === 'guru' ? openAddTeacherModal : openAddStudentModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>{activeTab === 'guru' ? 'Tambah Guru Baru' : 'Tambah Murid Baru'}</span>
          </button>
        </div>
      </div>


      {/* Main Tab Switcher */}
      <div className="flex border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('guru')}
          className={`flex items-center gap-2.5 px-5 py-3 text-sm font-bold border-b-2 transition-all ${
            activeTab === 'guru'
              ? 'border-blue-600 text-blue-700 bg-blue-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Data Guru</span>
          <span className="ml-1.5 px-2 py-0.5 text-xs rounded-full bg-blue-100 text-blue-800 font-mono">
            {teachers.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('murid')}
          className={`flex items-center gap-2.5 px-5 py-3 text-sm font-bold border-b-2 transition-all ${
            activeTab === 'murid'
              ? 'border-blue-600 text-blue-700 bg-blue-50/50'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
          }`}
        >
          <GraduationCap className="w-4 h-4" />
          <span>Data Murid / Siswa</span>
          <span className="ml-1.5 px-2 py-0.5 text-xs rounded-full bg-indigo-100 text-indigo-800 font-mono">
            {students.length}
          </span>
        </button>
      </div>

      {/* TAB 1: DATA GURU IPA */}
      {activeTab === 'guru' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={teacherSearch}
                onChange={(e) => setTeacherSearch(e.target.value)}
                placeholder="Cari nama guru, mata pelajaran, atau catatan tambahan..."
                className="w-full pl-9 pr-4 py-2 text-xs border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500 bg-slate-50/50"
              />
              {teacherSearch && (
                <button
                  type="button"
                  onClick={() => setTeacherSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs">
              <div className="flex items-center gap-1.5 text-slate-500 font-medium">
                <Filter className="w-3.5 h-3.5" />
                <span>Mapel:</span>
              </div>
              <select
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold bg-white text-slate-700 focus:outline-hidden focus:ring-2 focus:ring-blue-500 shadow-2xs cursor-pointer"
              >
                <option value="all">Semua Mata Pelajaran ({teachers.length})</option>
                {TEACHER_SUBJECT_OPTIONS.map((subj) => {
                  const count = teachers.filter((t) => t.subject === subj).length;
                  return (
                    <option key={subj} value={subj}>
                      {subj} {count > 0 ? `(${count})` : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* Teacher List Ke Bawah */}
          {filteredTeachers.length === 0 ? (
            <div className="bg-white p-12 text-center rounded-2xl border border-slate-200/90 text-slate-400 space-y-2">
              <Users className="w-10 h-10 mx-auto text-slate-300" />
              <p className="text-sm font-semibold text-slate-700">Tidak ada data guru yang cocok</p>
              <p className="text-xs text-slate-400">
                Coba ubah kata kunci pencarian atau sesuaikan filter mata pelajaran.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
              {/* Header List Ke Bawah */}
              <div className="hidden sm:grid grid-cols-12 gap-4 px-6 py-3.5 bg-slate-50/90 border-b border-slate-200 text-slate-600 uppercase text-[10px] tracking-wider font-bold items-center">
                <div className="col-span-1 text-center">No</div>
                <div className="col-span-3">Nama Lengkap</div>
                <div className="col-span-2">Mata Pelajaran</div>
                <div className="col-span-2">Status Pinjaman Alat</div>
                <div className="col-span-3">Biometrik Fingerprint</div>
                <div className="col-span-1 text-right">Aksi</div>
              </div>

              {/* List Items Ke Bawah */}
              <div className="divide-y divide-slate-100">
                {filteredTeachers.map((teacher, index) => {
                  const teacherBorrows = getTeacherActiveBorrows(teacher.name);
                  return (
                    <div
                      key={teacher.id}
                      className="p-4 sm:px-6 sm:py-4 hover:bg-blue-50/30 transition-colors flex flex-col sm:grid sm:grid-cols-12 sm:gap-4 sm:items-center text-xs group"
                    >
                      {/* Kolom No */}
                      <div className="hidden sm:block sm:col-span-1 text-center font-mono font-semibold text-slate-400">
                        {index + 1}
                      </div>

                      {/* Kolom Nama Lengkap */}
                      <div className="sm:col-span-3 flex items-center justify-between sm:justify-start gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="sm:hidden font-mono text-[11px] font-bold text-slate-400 w-5">
                            #{index + 1}
                          </span>
                          <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 font-bold flex items-center justify-center shrink-0 text-xs shadow-2xs">
                            {teacher.name.replace(/^(Ustadzah|Ustadz|Pak|Bu)\s+/i, '').charAt(0)}
                          </div>
                          <div className="min-w-0">
                            <h4 className="font-bold text-slate-900 text-sm truncate group-hover:text-blue-700 transition-colors">
                              {teacher.name}
                            </h4>
                            <span className="sm:hidden text-[10px] font-medium text-slate-500 block mt-0.5">
                              {teacher.subject}
                            </span>
                          </div>
                        </div>

                        {/* Mobile Actions */}
                        <div className="flex sm:hidden items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditTeacherModal(teacher)}
                            className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                            title="Edit Data Guru"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm(`Hapus data guru ${teacher.name}?`)) {
                                deleteTeacher(teacher.id);
                              }
                            }}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                            title="Hapus Data Guru"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Kolom Mata Pelajaran */}
                      <div className="mt-2 sm:mt-0 sm:col-span-2">
                        <span
                          className={`inline-flex items-center text-[11px] font-bold px-2.5 py-1 rounded-md border ${getSubjectColorBadge(
                            teacher.subject
                          )}`}
                        >
                          {teacher.subject}
                        </span>
                      </div>

                      {/* Kolom Status Pinjaman Alat */}
                      <div className="mt-2 sm:mt-0 sm:col-span-2">
                        <div className="sm:hidden text-[10px] font-semibold text-slate-500 mb-0.5">
                          Status Pinjaman Alat:
                        </div>
                        {teacherBorrows.length > 0 ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                            Sedang Pinjam ({teacherBorrows.length} Alat)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>Bebas Pinjaman</span>
                          </span>
                        )}
                      </div>

                      {/* Kolom Biometrik Fingerprint */}
                      <div className="mt-2 sm:mt-0 sm:col-span-3">
                        <div className="sm:hidden text-[10px] font-semibold text-slate-500 mb-0.5">
                          Biometrik Fingerprint:
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const nextStatus = teacher.fingerprintStatus === 'Recorded' ? 'belum input' : 'Recorded';
                            updateTeacher(teacher.id, { fingerprintStatus: nextStatus });
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer ${
                            teacher.fingerprintStatus === 'Recorded'
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 hover:bg-emerald-200'
                              : 'bg-amber-100 text-amber-800 border border-amber-300 hover:bg-amber-200'
                          }`}
                          title="Klik untuk mengubah status rekam fingerprint"
                        >
                          <Fingerprint className="w-3.5 h-3.5 shrink-0" />
                          <span>{teacher.fingerprintStatus === 'Recorded' ? 'Recorded' : 'belum input'}</span>
                        </button>
                      </div>

                      {/* Kolom Aksi (Desktop) */}
                      <div className="hidden sm:flex sm:col-span-1 items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEditTeacherModal(teacher)}
                          className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                          title="Edit Data Guru"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm(`Hapus data guru ${teacher.name}?`)) {
                              deleteTeacher(teacher.id);
                            }
                          }}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                          title="Hapus Data Guru"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DATA MURID / SISWA */}
      {activeTab === 'murid' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/90 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Cari nama murid, NIS, NISN, atau kelas..."
                className="w-full pl-9 pr-4 py-2 text-xs border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500 bg-slate-50/50"
              />
              {studentSearch && (
                <button
                  type="button"
                  onClick={() => setStudentSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="flex items-center gap-1.5 text-slate-500 font-medium">
                <Filter className="w-3.5 h-3.5" />
                <span>Kelas:</span>
              </div>
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                aria-label="Filter Kelas"
                className="px-3 py-1.5 border border-slate-300 rounded-lg text-slate-700 bg-white font-semibold focus:outline-hidden focus:ring-2 focus:ring-blue-500 shadow-2xs cursor-pointer"
              >
                <option value="all">Semua Kelas ({students.length})</option>
                {availableClasses.map((c) => {
                  const count = students.filter(
                    (s) => s.classGroup.trim().toLowerCase() === c.trim().toLowerCase()
                  ).length;
                  return (
                    <option key={c} value={c}>
                      {c} ({count} siswa)
                    </option>
                  );
                })}
              </select>

              <button
                type="button"
                onClick={openAddClassModal}
                className="p-2 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 transition-colors cursor-pointer shadow-2xs"
                title="Tambah Kelas"
                aria-label="Tambah Kelas"
              >
                <Plus className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={openEditClassModal}
                disabled={availableClasses.length === 0}
                className="p-2 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 disabled:opacity-50 disabled:cursor-not-allowed text-blue-700 transition-colors cursor-pointer shadow-2xs"
                title="Edit Kelas"
                aria-label="Edit Kelas"
              >
                <Edit3 className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={openDeleteClassModal}
                disabled={availableClasses.length === 0}
                className="p-2 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 disabled:opacity-50 disabled:cursor-not-allowed text-red-700 transition-colors cursor-pointer shadow-2xs"
                title="Hapus Kelas"
                aria-label="Hapus Kelas"
              >
                <Trash2 className="w-4 h-4" />
              </button>

              <select
                value={studentBorrowFilter}
                onChange={(e) => setStudentBorrowFilter(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-slate-700 bg-white font-medium focus:outline-hidden focus:ring-2 focus:ring-blue-500"
              >
                <option value="all">Semua Status Alat</option>
                <option value="borrowing">Sedang Pinjam Alat</option>
                <option value="free">Bebas Pinjam Alat</option>
              </select>
            </div>
          </div>

          {classFilter === 'all' && (
            <div className="px-4 py-2 bg-amber-50/80 border border-amber-200/80 rounded-xl text-[11px] text-amber-800 flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>
                Pilih salah satu <strong>Kelas</strong> pada filter di atas (bukan <em>Semua Kelas</em>) untuk mengaktifkan tombol <strong>Import Murid</strong> dari tabel Excel.
              </span>
            </div>
          )}

          {/* Student Table View */}
          {filteredStudents.length === 0 ? (
            <div className="bg-white p-12 text-center rounded-2xl border border-slate-200/90 text-slate-400 space-y-2">
              <GraduationCap className="w-10 h-10 mx-auto text-slate-300" />
              <p className="text-sm font-semibold text-slate-700">Tidak ada data siswa yang cocok</p>
              <p className="text-xs text-slate-400">
                Silakan sesuaikan kata kunci pencarian atau filter kelas.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/90 border-b border-slate-200 text-slate-700 uppercase text-[11px] tracking-wider font-bold">
                    <tr>
                      <th className="px-4 py-3.5 w-14 text-center">No</th>
                      <th className="px-5 py-3.5">Nama Siswa</th>
                      <th className="px-5 py-3.5">Kelas</th>
                      <th className="px-5 py-3.5">Status Pinjaman Alat</th>
                      <th className="px-5 py-3.5">Biometrik Fingerprint</th>
                      <th className="px-5 py-3.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {filteredStudents.map((student, idx) => {
                      const activeBorrows = getStudentActiveBorrows(student.name);
                      const displayNo =
                        classFilter !== 'all' ? (student.nomor ?? idx + 1) : idx + 1;
                      return (
                        <tr key={student.id} className="hover:bg-slate-50/80 transition-colors">
                          {/* No */}
                          <td className="px-4 py-3.5 text-center font-mono font-semibold text-slate-500">
                            {displayNo}
                          </td>

                          {/* Nama Siswa */}
                          <td className="px-5 py-3.5 font-semibold text-slate-900">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 font-bold flex items-center justify-center shrink-0 text-xs shadow-2xs">
                                {student.name.charAt(0)}
                              </div>
                              <div className="min-w-0">
                                <span className="font-bold text-slate-900 text-sm block truncate max-w-[220px]">
                                  {student.name}
                                </span>
                                <span className="text-[10px] text-slate-400 font-mono">
                                  NIS: {student.nis}
                                </span>
                              </div>
                            </div>
                          </td>

                          {/* Kelas */}
                          <td className="px-5 py-3.5">
                            <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold">
                              {student.classGroup}
                            </span>
                          </td>

                          {/* Status Pinjaman Alat */}
                          <td className="px-5 py-3.5">
                            {activeBorrows.length > 0 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setInspectStudentBorrows({
                                    student,
                                    activeBorrows,
                                  })
                                }
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold hover:bg-amber-100 transition-colors shadow-2xs cursor-pointer"
                                title="Klik untuk melihat detail alat yang dipinjam"
                              >
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                <span>Sedang Pinjam ({activeBorrows.length} Alat)</span>
                                <Eye className="w-3.5 h-3.5 ml-0.5 text-amber-700" />
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span>Bebas Pinjaman</span>
                              </span>
                            )}
                          </td>

                          {/* Biometrik Fingerprint */}
                          <td className="px-5 py-3.5">
                            <button
                              type="button"
                              onClick={() => {
                                const nextStatus = student.fingerprintStatus === 'Recorded' ? 'belum input' : 'Recorded';
                                updateStudent(student.id, { fingerprintStatus: nextStatus });
                              }}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer ${
                                student.fingerprintStatus === 'Recorded'
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 hover:bg-emerald-200'
                                  : 'bg-amber-100 text-amber-800 border border-amber-300 hover:bg-amber-200'
                              }`}
                              title="Klik untuk mengubah status rekam fingerprint"
                            >
                              <Fingerprint className="w-3.5 h-3.5 shrink-0" />
                              <span>{student.fingerprintStatus === 'Recorded' ? 'Recorded' : 'belum input'}</span>
                            </button>
                          </td>

                          {/* Aksi */}
                          <td className="px-5 py-3.5 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => openEditStudentModal(student)}
                                className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                                title="Edit Data Siswa"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (confirm(`Hapus data siswa ${student.name}?`)) {
                                    deleteStudent(student.id);
                                  }
                                }}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                                title="Hapus Data Siswa"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL: Tambah / Edit Guru */}
      {isTeacherModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 relative animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">
                    {editingTeacher ? 'Edit Data Guru' : 'Tambah Guru Baru'}
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Sistem Inventarisasi & Pengelolaan Laboratorium IPA
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsTeacherModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleTeacherSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nama Lengkap & Gelar <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={teacherName}
                  onChange={(e) => setTeacherName(e.target.value)}
                  placeholder="Contoh: Ustadzah Nurul Hidayah, S.Si"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Mata Pelajaran <span className="text-red-500">*</span>
                </label>
                <select
                  value={teacherSubject}
                  onChange={(e) => setTeacherSubject(e.target.value as TeacherSubject)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500 bg-white cursor-pointer"
                >
                  <option value="PAI">PAI</option>
                  <option value="Bahasa Indonesia">Bahasa Indonesia</option>
                  <option value="Matematika">Matematika</option>
                  <option value="Fisika">Fisika</option>
                  <option value="Kimia">Kimia</option>
                  <option value="Biologi">Biologi</option>
                  <option value="Sosiologi">Sosiologi</option>
                  <option value="Ekonomi">Ekonomi</option>
                  <option value="Sejarah">Sejarah</option>
                  <option value="Geografi">Geografi</option>
                  <option value="Bahasa Inggris">Bahasa Inggris</option>
                  <option value="PJOK">PJOK</option>
                  <option value="Informatika">Informatika</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Catatan Tambahan
                </label>
                <textarea
                  rows={2}
                  value={teacherNotes}
                  onChange={(e) => setTeacherNotes(e.target.value)}
                  placeholder="Misal: Koordinator Praktikum Biologi, Pembina OSN, dsb."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsTeacherModalOpen(false)}
                  className="px-4 py-2 font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs"
                >
                  {editingTeacher ? 'Simpan Perubahan' : 'Tambah Guru Baru'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Tambah / Edit Siswa */}
      {isStudentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 relative animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
                  <GraduationCap className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">
                    {editingStudent ? 'Edit Data Murid' : 'Tambah Murid Baru'}
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Data Praktikan Laboratorium IPA
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsStudentModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleStudentSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nama Lengkap Siswa *
                </label>
                <input
                  type="text"
                  required
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="Contoh: Muhammad Farhan Al-Ghifari"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    NIS (Nomor Induk Siswa) *
                  </label>
                  <input
                    type="text"
                    required
                    value={studentNis}
                    onChange={(e) => setStudentNis(e.target.value)}
                    placeholder="Contoh: 212210045"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Kelas *
                  </label>
                  <select
                    required
                    value={studentClass}
                    onChange={(e) => setStudentClass(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 bg-white font-semibold text-slate-800"
                  >
                    {availableClasses.map((cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ))}
                    {studentClass && !availableClasses.some((c) => c.trim().toLowerCase() === studentClass.trim().toLowerCase()) && (
                      <option value={studentClass}>{studentClass}</option>
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nomor Urut di Kelas
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={studentNomor}
                    onChange={(e) => setStudentNomor(e.target.value)}
                    placeholder="Contoh: 1"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Status Siswa
                  </label>
                  <select
                    value={studentStatus}
                    onChange={(e) => setStudentStatus(e.target.value as Student['status'])}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 bg-white"
                  >
                    <option value="Aktif">Aktif</option>
                    <option value="Alumni">Alumni</option>
                    <option value="Pindah">Pindah</option>
                  </select>
                </div>
              </div>



              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsStudentModalOpen(false)}
                  className="px-4 py-2 font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs"
                >
                  {editingStudent ? 'Simpan Perubahan' : 'Tambah Murid Baru'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Detail Peminjaman Aktif Siswa */}
      {inspectStudentBorrows && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 relative animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
                  <Wrench className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">
                    Peminjaman Aktif: {inspectStudentBorrows.student.name}
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Kelas: {inspectStudentBorrows.student.classGroup} · NIS: {inspectStudentBorrows.student.nis}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectStudentBorrows(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <p className="text-xs text-slate-600 font-medium">
                Daftar alat laboratorium yang saat ini berstatus sedang dipinjam:
              </p>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {inspectStudentBorrows.activeBorrows.map((b) => (
                  <div
                    key={b.id}
                    className="p-3 bg-amber-50/70 border border-amber-200/80 rounded-xl text-xs space-y-1.5"
                  >
                    <div className="flex items-start justify-between">
                      <span className="font-bold text-slate-900">{b.equipmentName}</span>
                      <span className="font-mono text-amber-800 font-bold bg-amber-100 px-2 py-0.5 rounded-md">
                        {b.quantity} Unit
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 flex items-center gap-3">
                      <span>Pinjam: {formatDate(b.borrowDate)}</span>
                      <span className="text-red-700 font-semibold">Tenggat: {formatDate(b.returnDueDate)}</span>
                    </div>
                    {b.purpose && (
                      <p className="text-[11px] text-slate-500 italic">
                        Keperluan: "{b.purpose}"
                      </p>
                    )}
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end">
                <button
                  type="button"
                  onClick={() => setInspectStudentBorrows(null)}
                  className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}



      {/* MODAL: Import Murid (Copy-Paste Tabel Excel) */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 relative animate-in fade-in zoom-in-95 duration-150 my-8 max-h-[90vh] flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 text-base">
                    Import Murid — Kelas {classFilter}
                  </h4>
                  <p className="text-xs text-slate-500">
                    Copy baris tabel dari Microsoft Excel lalu tempel (paste) langsung ke sini
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsImportModalOpen(false);
                  setExcelPasteText('');
                  setParsedExcelStudents([]);
                  setImportError('');
                  setImportSuccessMessage('');
                }}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body (Scrollable) */}
            <div className="overflow-y-auto py-4 space-y-4 text-xs pr-1 flex-1">
              {/* Target Class Info + Format Guide */}
              <div className="p-3.5 bg-blue-50/80 border border-blue-200/80 rounded-xl space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-blue-900 text-xs">
                    Format Tabel Excel (3 Kolom):
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-blue-200 text-blue-800 text-[11px] font-bold">
                    <GraduationCap className="w-3.5 h-3.5 text-blue-600" />
                    <span>Kelas Tujuan: {classFilter}</span>
                  </span>
                </div>
                <p className="text-[11px] text-blue-800 leading-relaxed">
                  Urutan kolom dari Excel harus:{' '}
                  <span className="font-mono bg-blue-100 px-1.5 py-0.5 rounded text-blue-900 font-semibold">Nomor</span>{' '}
                  <span className="font-mono bg-blue-100 px-1.5 py-0.5 rounded text-blue-900 font-semibold">NIS</span>{' '}
                  <span className="font-mono bg-blue-100 px-1.5 py-0.5 rounded text-blue-900 font-semibold">Nama</span>.
                  Pilih data di Excel (boleh dengan atau tanpa baris judul), tekan <strong>Ctrl+C</strong>, lalu tekan <strong>Ctrl+V</strong> pada kotak di bawah.
                </p>
                <div className="bg-white border border-blue-200/80 rounded-lg overflow-hidden">
                  <table className="w-full text-[11px] text-left">
                    <thead className="bg-slate-100 text-slate-600 font-bold">
                      <tr>
                        <th className="px-2.5 py-1 border-r border-slate-200 w-16">Nomor</th>
                        <th className="px-2.5 py-1 border-r border-slate-200 w-28">NIS</th>
                        <th className="px-2.5 py-1">Nama</th>
                      </tr>
                    </thead>
                    <tbody className="text-slate-500 divide-y divide-slate-100">
                      <tr>
                        <td className="px-2.5 py-1 border-r border-slate-100 font-mono">1</td>
                        <td className="px-2.5 py-1 border-r border-slate-100 font-mono">242510001</td>
                        <td className="px-2.5 py-1">Ahmad Fauzi</td>
                      </tr>
                      <tr>
                        <td className="px-2.5 py-1 border-r border-slate-100 font-mono">2</td>
                        <td className="px-2.5 py-1 border-r border-slate-100 font-mono">242510002</td>
                        <td className="px-2.5 py-1">Fatimah Azzahra</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Paste Box */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="excel-paste-input" className="font-semibold text-slate-700">
                    Tempel (Paste) Data dari Excel di Sini:
                  </label>
                  {excelPasteText && (
                    <button
                      type="button"
                      onClick={() => {
                        setExcelPasteText('');
                        setParsedExcelStudents([]);
                        setImportError('');
                        setImportSuccessMessage('');
                      }}
                      className="text-[11px] font-semibold text-slate-500 hover:text-red-600 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Bersihkan</span>
                    </button>
                  )}
                </div>
                <textarea
                  id="excel-paste-input"
                  rows={6}
                  autoFocus
                  value={excelPasteText}
                  onChange={(e) => handleExcelPasteChange(e.target.value)}
                  placeholder={`Tempel data tabel Excel di sini (Ctrl+V)...\nContoh:\n1\t242510001\tAhmad Fauzi\n2\t242510002\tFatimah Azzahra`}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-mono text-xs text-slate-800 bg-slate-50/60 placeholder:text-slate-400"
                />
              </div>

              {/* Error Alert */}
              {importError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{importError}</span>
                </div>
              )}

              {/* Success Alert */}
              {importSuccessMessage && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-700 text-xs flex items-center gap-2">
                  <Check className="w-4 h-4 shrink-0 text-emerald-600" />
                  <span className="font-semibold">{importSuccessMessage}</span>
                </div>
              )}

              {/* Preview Table */}
              {parsedExcelStudents.length > 0 && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      Pratinjau Data Murid ({parsedExcelStudents.length} Siswa Siap Diimpor ke {classFilter})
                    </span>
                  </div>
                  <div className="border border-slate-200 rounded-xl overflow-hidden max-h-52 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-100 text-slate-600 sticky top-0 text-[10px] uppercase font-bold">
                        <tr>
                          <th className="p-2.5 w-16 text-center">Nomor</th>
                          <th className="p-2.5 w-32">NIS</th>
                          <th className="p-2.5">Nama</th>
                          <th className="p-2.5 w-32">Kelas</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parsedExcelStudents.map((s, i) => (
                          <tr key={i} className="hover:bg-slate-50">
                            <td className="p-2.5 text-center font-mono text-slate-500">{s.nomor}</td>
                            <td className="p-2.5 font-mono text-slate-700">{s.nis}</td>
                            <td className="p-2.5 font-semibold text-slate-800">{s.name}</td>
                            <td className="p-2.5">
                              <span className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                                {classFilter}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Footer Buttons */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsImportModalOpen(false);
                  setExcelPasteText('');
                  setParsedExcelStudents([]);
                  setImportError('');
                  setImportSuccessMessage('');
                }}
                className="px-4 py-2 font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer text-xs transition-colors"
              >
                Tutup
              </button>
              <button
                type="button"
                disabled={isImporting || parsedExcelStudents.length === 0 || classFilter === 'all'}
                onClick={handleExecuteImport}
                className={`px-5 py-2 font-bold text-white rounded-xl shadow-xs text-xs flex items-center gap-2 transition-all ${
                  isImporting || parsedExcelStudents.length === 0 || classFilter === 'all'
                    ? 'bg-slate-300 cursor-not-allowed text-slate-500'
                    : 'bg-blue-600 hover:bg-blue-700 active:scale-95 cursor-pointer'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {isImporting
                    ? 'Sedang Mengimpor...'
                    : `Import ${parsedExcelStudents.length} Murid`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: Tambah Kelas Baru */}
      {isAddClassModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 relative animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <Plus className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">Tambah Kelas Baru</h4>
                  <p className="text-[11px] text-slate-500">
                    Tambahkan kelas baru ke daftar Data Murid / Siswa
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddClassModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddClassSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nama Kelas <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newClassName}
                  onChange={(e) => {
                    setNewClassName(e.target.value);
                    setAddClassError('');
                  }}
                  placeholder="Contoh: 10 Fatimah atau 12 MIPA 4"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500 font-semibold text-slate-800"
                />
                {addClassError && (
                  <p className="text-[11px] text-red-600 font-medium mt-1.5 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{addClassError}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddClassModalOpen(false)}
                  className="px-4 py-2 font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isAddingClass}
                  className="px-5 py-2 font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-xl shadow-xs cursor-pointer"
                >
                  {isAddingClass ? 'Menyimpan...' : 'Simpan Kelas'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Edit Nama Kelas */}
      {isEditClassModalOpen && (() => {
        const affectedCount = classToEdit
          ? students.filter(
              (s) => s.classGroup.trim().toLowerCase() === classToEdit.trim().toLowerCase()
            ).length
          : 0;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 relative animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
                    <Edit3 className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">Edit Nama Kelas</h4>
                    <p className="text-[11px] text-slate-500">
                      Perbarui nama kelas beserta data siswa di dalamnya
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsEditClassModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleEditClassSubmit} className="space-y-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Pilih Kelas yang Akan Diubah <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={classToEdit}
                    onChange={(e) => {
                      setClassToEdit(e.target.value);
                      setEditedClassName(e.target.value);
                      setEditClassError('');
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500 bg-white font-semibold text-slate-800 cursor-pointer"
                  >
                    {availableClasses.map((cls) => {
                      const count = students.filter(
                        (s) => s.classGroup.trim().toLowerCase() === cls.trim().toLowerCase()
                      ).length;
                      return (
                        <option key={cls} value={cls}>
                          {cls} ({count} siswa)
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nama Kelas Baru <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={editedClassName}
                    onChange={(e) => {
                      setEditedClassName(e.target.value);
                      setEditClassError('');
                    }}
                    placeholder="Contoh: 10 Fatimah atau 12 MIPA 4"
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-blue-500 font-semibold text-slate-800"
                  />
                  {affectedCount > 0 && (
                    <p className="text-[11px] text-slate-500 mt-1.5">
                      Sebanyak <strong>{affectedCount} siswa</strong> di kelas ini akan otomatis diperbarui ke nama kelas baru.
                    </p>
                  )}
                  {editClassError && (
                    <p className="text-[11px] text-red-600 font-medium mt-1.5 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{editClassError}</span>
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsEditClassModalOpen(false)}
                    disabled={isEditingClass}
                    className="px-4 py-2 font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={!classToEdit || isEditingClass}
                    className="px-5 py-2 font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-xl shadow-xs cursor-pointer"
                  >
                    {isEditingClass ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* MODAL: Hapus Kelas & Data Siswa di Dalamnya */}
      {isDeleteClassModalOpen && (() => {
        const affectedStudents = classToDelete
          ? students.filter(
              (s) => s.classGroup.trim().toLowerCase() === classToDelete.trim().toLowerCase()
            )
          : [];

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 relative animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-red-100 text-red-600 flex items-center justify-center">
                    <Trash2 className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">Hapus Kelas</h4>
                    <p className="text-[11px] text-slate-500">
                      Menghapus kelas sekaligus seluruh data siswa di dalamnya
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsDeleteClassModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Pilih Kelas yang Akan Dihapus <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={classToDelete}
                    onChange={(e) => setClassToDelete(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-red-500 bg-white font-semibold text-slate-800 cursor-pointer"
                  >
                    {availableClasses.map((cls) => {
                      const count = students.filter(
                        (s) => s.classGroup.trim().toLowerCase() === cls.trim().toLowerCase()
                      ).length;
                      return (
                        <option key={cls} value={cls}>
                          {cls} ({count} siswa)
                        </option>
                      );
                    })}
                  </select>
                </div>

                {classToDelete && (
                  <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl space-y-2 text-red-800">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="font-bold">
                          Peringatan: Hapus Kelas "{classToDelete}"
                        </p>
                        <p className="text-[11px] leading-relaxed">
                          Menghapus kelas ini akan otomatis <strong>menghapus permanen semua data siswa ({affectedStudents.length} anak)</strong> yang terdaftar di kelas <strong>{classToDelete}</strong>. Tindakan ini tidak dapat dibatalkan.
                        </p>
                      </div>
                    </div>

                    {affectedStudents.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-red-200/80 max-h-32 overflow-y-auto space-y-1">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-red-700">
                          Daftar Siswa yang Akan Terhapus:
                        </p>
                        <ul className="text-[11px] space-y-0.5 text-red-900">
                          {affectedStudents.map((st, idx) => (
                            <li key={st.id} className="truncate">
                              {idx + 1}. {st.name} <span className="text-red-600 font-mono">({st.nis})</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {deleteClassError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{deleteClassError}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsDeleteClassModalOpen(false)}
                    disabled={isDeletingClass}
                    className="px-4 py-2 font-semibold text-slate-600 hover:bg-slate-100 rounded-xl cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmDeleteClass}
                    disabled={!classToDelete || isDeletingClass}
                    className="px-4 py-2 font-bold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-xl shadow-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>
                      {isDeletingClass
                        ? 'Menghapus...'
                        : affectedStudents.length > 0
                        ? `Hapus Kelas & ${affectedStudents.length} Siswa`
                        : 'Hapus Kelas'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
