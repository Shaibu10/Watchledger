import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getTodayDateString, round2, sanitizeCode } from '../lib/calculations';
import {
  SCHEMA_LIMITS,
  type EvaluationItem,
  type EvaluationQuestion,
  type EvaluationQuestionType,
  type Guard,
  type OfficerEvaluation,
  type Site,
  type YesNoValue,
} from '../types/ledger';

function clampStr(val: string, max: number): string {
  return val.trim().slice(0, max);
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, SCHEMA_LIMITS.ID_MAX);
}

// ------------------------------------------------------------------
// Evaluation Question Templates (Editable)
// ------------------------------------------------------------------
export async function fetchEvaluationQuestions(uid: string): Promise<EvaluationQuestion[]> {
  const path = `users/${uid}/evaluationQuestions`;
  try {
    const q = query(
      collection(db, 'users', uid, 'evaluationQuestions'),
      where('ownerId', '==', uid),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<EvaluationQuestion, 'id'>) }))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.category.localeCompare(b.category));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createEvaluationQuestion(
  uid: string,
  input: {
    prompt: string;
    category: string;
    type: EvaluationQuestionType;
    required: boolean;
    sortOrder: number;
    isActive: boolean;
  },
): Promise<EvaluationQuestion> {
  const id = makeDocId('eq');
  const path = `users/${uid}/evaluationQuestions/${id}`;
  const data = {
    ownerId: uid,
    prompt: clampStr(input.prompt, SCHEMA_LIMITS.EVAL_PROMPT_MAX),
    category: clampStr(input.category, SCHEMA_LIMITS.EVAL_CATEGORY_MAX) || 'General',
    type: input.type,
    required: Boolean(input.required),
    sortOrder: Math.max(0, Math.min(1000, Math.round(input.sortOrder || 0))),
    isActive: Boolean(input.isActive),
  };
  try {
    await setDoc(doc(db, 'users', uid, 'evaluationQuestions', id), {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { id, ...data };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateEvaluationQuestion(
  uid: string,
  questionId: string,
  input: {
    prompt: string;
    category: string;
    type: EvaluationQuestionType;
    required: boolean;
    sortOrder: number;
    isActive: boolean;
  },
): Promise<void> {
  const path = `users/${uid}/evaluationQuestions/${questionId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'evaluationQuestions', questionId), {
      prompt: clampStr(input.prompt, SCHEMA_LIMITS.EVAL_PROMPT_MAX),
      category: clampStr(input.category, SCHEMA_LIMITS.EVAL_CATEGORY_MAX) || 'General',
      type: input.type,
      required: Boolean(input.required),
      sortOrder: Math.max(0, Math.min(1000, Math.round(input.sortOrder || 0))),
      isActive: Boolean(input.isActive),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteEvaluationQuestion(uid: string, questionId: string): Promise<void> {
  const path = `users/${uid}/evaluationQuestions/${questionId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'evaluationQuestions', questionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadDefaultEvaluationQuestions(
  uid: string,
): Promise<EvaluationQuestion[]> {
  const path = `users/${uid}/evaluationQuestions`;
  const defaults: {
    id: string;
    category: string;
    prompt: string;
    type: EvaluationQuestionType;
    required: boolean;
    sortOrder: number;
  }[] = [
    {
      id: 'eq_default_punctuality',
      category: 'Punctuality & Attendance',
      prompt: 'Reports to assigned post on time and completes full shift handover.',
      type: 'rating',
      required: true,
      sortOrder: 1,
    },
    {
      id: 'eq_default_vigilance',
      category: 'Invigilation & Vigilance',
      prompt: 'Maintains active supervision throughout exam sessions and patrols without distraction.',
      type: 'rating',
      required: true,
      sortOrder: 2,
    },
    {
      id: 'eq_default_conduct',
      category: 'Appearance & Conduct',
      prompt: 'Displays professional bearing, clear communication, and calm authority with candidates and staff.',
      type: 'rating',
      required: true,
      sortOrder: 3,
    },
    {
      id: 'eq_default_protocols',
      category: 'Compliance',
      prompt: 'Adheres strictly to ID verification, script seal, and room access protocols.',
      type: 'rating',
      required: true,
      sortOrder: 4,
    },
    {
      id: 'eq_default_incidents',
      category: 'Reporting',
      prompt: 'Were all shift incidents and attendance logs accurately documented before sign-off?',
      type: 'yes_no',
      required: true,
      sortOrder: 5,
    },
    {
      id: 'eq_default_comments',
      category: 'Summary Feedback',
      prompt: 'Summarize key strengths, areas for improvement, or follow-up training recommendations.',
      type: 'text',
      required: false,
      sortOrder: 6,
    },
  ];

  try {
    const batch = writeBatch(db);
    const created: EvaluationQuestion[] = [];
    for (const q of defaults) {
      const data = {
        ownerId: uid,
        prompt: q.prompt,
        category: q.category,
        type: q.type,
        required: q.required,
        sortOrder: q.sortOrder,
        isActive: true,
      };
      batch.set(doc(db, 'users', uid, 'evaluationQuestions', q.id), {
        ...data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      created.push({ id: q.id, ...data });
    }
    await batch.commit();
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ------------------------------------------------------------------
// Officer Evaluations & Snapshotted Items
// ------------------------------------------------------------------
export async function fetchEvaluations(uid: string): Promise<OfficerEvaluation[]> {
  const path = `users/${uid}/evaluations`;
  try {
    const q = query(
      collection(db, 'users', uid, 'evaluations'),
      where('ownerId', '==', uid),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<OfficerEvaluation, 'id'>) }))
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchEvaluationItems(
  uid: string,
  evaluationId: string,
): Promise<EvaluationItem[]> {
  const path = `users/${uid}/evaluations/${evaluationId}/items`;
  try {
    const q = query(
      collection(db, 'users', uid, 'evaluations', evaluationId, 'items'),
      where('ownerId', '==', uid),
      limit(150),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<EvaluationItem, 'id'>) }))
      .sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createEvaluation(
  uid: string,
  input: {
    guard: Guard;
    site: Site | null;
    title: string;
    periodLabel: string;
    dueDate: string;
    instructions: string;
    status: 'draft' | 'posted';
    questions: EvaluationQuestion[];
  },
): Promise<OfficerEvaluation> {
  const evaluationId = makeDocId('eval');
  const path = `users/${uid}/evaluations/${evaluationId}`;
  const cleanBadge = sanitizeCode(input.guard.badgeNumber, SCHEMA_LIMITS.BADGE_MAX) || 'N-A';

  const evalData = {
    ownerId: uid,
    guardId: input.guard.id,
    guardName: clampStr(input.guard.fullName, SCHEMA_LIMITS.GUARD_NAME_MAX),
    badgeNumber: cleanBadge,
    siteId: input.site ? input.site.id : '',
    siteName: input.site ? clampStr(input.site.name, SCHEMA_LIMITS.SITE_NAME_MAX) : '',
    title: clampStr(input.title, SCHEMA_LIMITS.EVAL_TITLE_MAX),
    periodLabel: clampStr(input.periodLabel, SCHEMA_LIMITS.EVAL_PERIOD_MAX),
    dueDate: input.dueDate,
    instructions: clampStr(input.instructions, SCHEMA_LIMITS.EVAL_INSTRUCTIONS_MAX),
    status: input.status,
    totalQuestions: input.questions.length,
    answeredCount: 0,
    averageRating: 0,
    ratingCount: 0,
    respondentName: '',
    submittedDate: '',
    reviewerNotes: '',
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid, 'evaluations', evaluationId), {
      ...evalData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    input.questions.forEach((q, idx) => {
      const itemId = makeDocId('ei');
      batch.set(doc(db, 'users', uid, 'evaluations', evaluationId, 'items', itemId), {
        ownerId: uid,
        evaluationId,
        questionId: q.id,
        prompt: clampStr(q.prompt, SCHEMA_LIMITS.EVAL_PROMPT_MAX),
        category: clampStr(q.category, SCHEMA_LIMITS.EVAL_CATEGORY_MAX) || 'General',
        type: q.type,
        required: Boolean(q.required),
        sortOrder: idx + 1,
        ratingValue: 0,
        yesNoValue: 'unset' as YesNoValue,
        textValue: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await batch.commit();
    return { id: evaluationId, ...evalData };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function setEvaluationStatus(
  uid: string,
  evaluationId: string,
  status: 'draft' | 'posted',
): Promise<void> {
  const path = `users/${uid}/evaluations/${evaluationId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'evaluations', evaluationId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateDraftEvaluationItem(
  uid: string,
  evaluationId: string,
  itemId: string,
  input: {
    prompt: string;
    category: string;
    type: EvaluationQuestionType;
    required: boolean;
    sortOrder: number;
  },
): Promise<void> {
  const path = `users/${uid}/evaluations/${evaluationId}/items/${itemId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'evaluations', evaluationId, 'items', itemId), {
      prompt: clampStr(input.prompt, SCHEMA_LIMITS.EVAL_PROMPT_MAX),
      category: clampStr(input.category, SCHEMA_LIMITS.EVAL_CATEGORY_MAX) || 'General',
      type: input.type,
      required: Boolean(input.required),
      sortOrder: Math.max(0, Math.min(1000, Math.round(input.sortOrder || 0))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitEvaluationResponse(
  uid: string,
  evaluationId: string,
  respondentName: string,
  items: EvaluationItem[],
): Promise<{
  answeredCount: number;
  ratingCount: number;
  averageRating: number;
  submittedDate: string;
}> {
  const path = `users/${uid}/evaluations/${evaluationId}`;
  let answeredCount = 0;
  let ratingCount = 0;
  let ratingSum = 0;

  for (const item of items) {
    if (item.type === 'rating' && item.ratingValue >= 1 && item.ratingValue <= 5) {
      answeredCount += 1;
      ratingCount += 1;
      ratingSum += item.ratingValue;
    } else if (item.type === 'yes_no' && (item.yesNoValue === 'yes' || item.yesNoValue === 'no')) {
      answeredCount += 1;
    } else if (item.type === 'text' && item.textValue.trim().length > 0) {
      answeredCount += 1;
    }
  }

  const averageRating = ratingCount > 0 ? round2(ratingSum / ratingCount) : 0;
  const submittedDate = getTodayDateString();

  try {
    const batch = writeBatch(db);
    for (const item of items) {
      batch.update(doc(db, 'users', uid, 'evaluations', evaluationId, 'items', item.id), {
        ratingValue:
          item.type === 'rating'
            ? Math.max(0, Math.min(5, Math.round(item.ratingValue || 0)))
            : 0,
        yesNoValue: item.type === 'yes_no' ? item.yesNoValue : 'unset',
        textValue:
          item.type === 'text' ? clampStr(item.textValue, SCHEMA_LIMITS.EVAL_ANSWER_MAX) : '',
        updatedAt: serverTimestamp(),
      });
    }
    batch.update(doc(db, 'users', uid, 'evaluations', evaluationId), {
      status: 'submitted',
      answeredCount,
      ratingCount,
      averageRating,
      respondentName: clampStr(respondentName, SCHEMA_LIMITS.GUARD_NAME_MAX),
      submittedDate,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { answeredCount, ratingCount, averageRating, submittedDate };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function reviewEvaluation(
  uid: string,
  evaluationId: string,
  reviewerNotes: string,
): Promise<void> {
  const path = `users/${uid}/evaluations/${evaluationId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'evaluations', evaluationId), {
      status: 'reviewed',
      reviewerNotes: clampStr(reviewerNotes, SCHEMA_LIMITS.EVAL_REVIEWER_NOTES_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDraftEvaluation(
  uid: string,
  evaluationId: string,
  itemIds: string[],
): Promise<void> {
  const path = `users/${uid}/evaluations/${evaluationId}`;
  try {
    const batch = writeBatch(db);
    for (const itemId of itemIds) {
      batch.delete(doc(db, 'users', uid, 'evaluations', evaluationId, 'items', itemId));
    }
    batch.delete(doc(db, 'users', uid, 'evaluations', evaluationId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
