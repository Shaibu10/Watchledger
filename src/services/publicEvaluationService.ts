import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getTodayDateString, round2 } from '../lib/calculations';
import {
  SCHEMA_LIMITS,
  type EvaluationItem,
  type EvaluationSubmission,
  type EvaluationSubmissionAnswer,
  type EvaluationSubmissionWithAnswers,
  type OfficerEvaluation,
  type PublicEvaluation,
  type PublicEvaluationItem,
  type PublicEvaluationSubmission,
  type PublicEvaluationSubmissionAnswer,
} from '../types/ledger';

const TOKEN_PATTERN = /^[a-f0-9]{32,64}$/;

export function isValidShareTokenFormat(token: string): boolean {
  return TOKEN_PATTERN.test(token);
}

export function generateShareToken(): string {
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateSubmissionId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `sub_${hex}`;
}

export function buildShareableEvaluationUrl(token: string): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('respond', token);
  return url.toString();
}

export function computeSubmissionSummary(
  items: Pick<EvaluationItem | PublicEvaluationItem, 'type' | 'ratingValue' | 'yesNoValue' | 'textValue'>[],
): {
  answeredCount: number;
  ratingCount: number;
  averageRating: number;
  ratingSum: number;
} {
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

  return {
    answeredCount,
    ratingCount,
    ratingSum,
    averageRating: ratingCount > 0 ? round2(ratingSum / ratingCount) : 0,
  };
}

export function computeAggregateFromSubmissions(
  submissions: EvaluationSubmissionWithAnswers[],
  items: EvaluationItem[],
): {
  responseCount: number;
  answeredCount: number;
  ratingCount: number;
  averageRating: number;
  submittedDate: string;
  respondentName: string;
} {
  if (submissions.length === 0) {
    return {
      responseCount: 0,
      answeredCount: 0,
      ratingCount: 0,
      averageRating: 0,
      submittedDate: '',
      respondentName: '',
    };
  }

  const itemTypeMap = new Map(items.map((it) => [it.id, it.type]));
  let totalAnswered = 0;
  let totalRatings = 0;
  let totalRatingSum = 0;
  let latestDate = '';
  let allAnonymous = true;

  for (const sub of submissions) {
    if (sub.submittedDate > latestDate) {
      latestDate = sub.submittedDate;
    }
    if (sub.respondentName !== 'Anonymous') {
      allAnonymous = false;
    }

    let subAnswered = 0;
    let subRatings = 0;
    let subSum = 0;
    const answers = Object.values(sub.answers);
    for (const ans of answers) {
      const qType = itemTypeMap.get(ans.sourceItemId);
      if (qType === 'rating' && ans.ratingValue >= 1 && ans.ratingValue <= 5) {
        subAnswered += 1;
        subRatings += 1;
        subSum += ans.ratingValue;
      } else if (qType === 'yes_no' && (ans.yesNoValue === 'yes' || ans.yesNoValue === 'no')) {
        subAnswered += 1;
      } else if (qType === 'text' && ans.textValue.trim().length > 0) {
        subAnswered += 1;
      }
    }

    totalAnswered += answers.length > 0 ? subAnswered : sub.answeredCount;
    totalRatings += answers.length > 0 ? subRatings : sub.ratingCount;
    totalRatingSum +=
      answers.length > 0 ? subSum : sub.ratingCount > 0 ? sub.averageRating * sub.ratingCount : 0;
  }

  let respondentName = 'Anonymous';
  if (submissions.length === 1) {
    respondentName = submissions[0].respondentName;
  } else if (!allAnonymous) {
    respondentName = `${submissions.length} responders`;
  } else {
    respondentName = `${submissions.length} anonymous`;
  }

  return {
    responseCount: submissions.length,
    answeredCount: Math.min(20000, totalAnswered),
    ratingCount: Math.min(20000, totalRatings),
    averageRating: totalRatings > 0 ? round2(totalRatingSum / totalRatings) : 0,
    submittedDate: latestDate || getTodayDateString(),
    respondentName: respondentName.slice(0, SCHEMA_LIMITS.GUARD_NAME_MAX),
  };
}

/**
 * Publishes an evaluation as a zero-PII capability-token form so multiple officers or
 * external supervisors can submit anonymously without signing in.
 */
export async function publishAnonymousShareLink(
  uid: string,
  organizationName: string,
  evaluation: OfficerEvaluation,
  items: EvaluationItem[],
): Promise<string> {
  const token = generateShareToken();
  const path = `publicEvaluations/${token}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'publicEvaluations', token), {
      ownerId: uid,
      shareToken: token,
      organizationName: organizationName.trim().slice(0, SCHEMA_LIMITS.ORG_NAME_MAX) || 'WatchLedger',
      title: evaluation.title.trim().slice(0, SCHEMA_LIMITS.EVAL_TITLE_MAX),
      guardName: evaluation.guardName.trim().slice(0, SCHEMA_LIMITS.GUARD_NAME_MAX),
      badgeNumber: evaluation.badgeNumber,
      siteName: (evaluation.siteName || '').trim().slice(0, SCHEMA_LIMITS.SITE_NAME_MAX),
      periodLabel: evaluation.periodLabel.trim().slice(0, SCHEMA_LIMITS.EVAL_PERIOD_MAX),
      dueDate: evaluation.dueDate,
      instructions: (evaluation.instructions || '').trim().slice(0, SCHEMA_LIMITS.EVAL_INSTRUCTIONS_MAX),
      status: 'open',
      totalQuestions: items.length,
      answeredCount: 0,
      averageRating: 0,
      ratingCount: 0,
      submittedDate: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const item of items) {
      batch.set(doc(db, 'publicEvaluations', token, 'items', item.id), {
        ownerId: uid,
        shareToken: token,
        sourceItemId: item.id,
        prompt: item.prompt.trim().slice(0, SCHEMA_LIMITS.EVAL_PROMPT_MAX),
        category: item.category.trim().slice(0, SCHEMA_LIMITS.EVAL_CATEGORY_MAX) || 'General',
        type: item.type,
        required: Boolean(item.required),
        sortOrder: item.sortOrder,
        ratingValue: 0,
        yesNoValue: 'unset',
        textValue: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.update(doc(db, 'users', uid, 'evaluations', evaluation.id), {
      status: 'posted',
      shareToken: token,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return token;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Revokes a shareable link and removes its public copy and subcollections.
 * Private submissions already synced to the workspace are preserved.
 */
export async function revokeAnonymousShareLink(
  uid: string,
  evaluationId: string,
  token: string,
  nextStatus: 'draft' | 'posted',
): Promise<void> {
  const path = `publicEvaluations/${token}`;
  try {
    const [itemsSnap, subsSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'publicEvaluations', token, 'items'),
          where('shareToken', '==', token),
          limit(150),
        ),
      ),
      getDocs(
        query(
          collection(db, 'publicEvaluations', token, 'submissions'),
          where('ownerId', '==', uid),
          limit(200),
        ),
      ),
    ]);

    const batch = writeBatch(db);
    for (const subDoc of subsSnap.docs) {
      const ansSnap = await getDocs(
        query(
          collection(db, 'publicEvaluations', token, 'submissions', subDoc.id, 'answers'),
          where('ownerId', '==', uid),
          limit(150),
        ),
      );
      for (const aDoc of ansSnap.docs) {
        batch.delete(aDoc.ref);
      }
      batch.delete(subDoc.ref);
    }

    for (const d of itemsSnap.docs) {
      batch.delete(d.ref);
    }
    batch.delete(doc(db, 'publicEvaluations', token));
    batch.update(doc(db, 'users', uid, 'evaluations', evaluationId), {
      status: nextStatus,
      shareToken: '',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Closes a posted evaluation (and its public shareable link if present) and moves
 * it to submitted status for coordinator review.
 */
export async function closeEvaluationForReview(
  uid: string,
  evaluation: OfficerEvaluation,
): Promise<void> {
  const path = `users/${uid}/evaluations/${evaluation.id}`;
  try {
    const batch = writeBatch(db);
    if (evaluation.shareToken && isValidShareTokenFormat(evaluation.shareToken)) {
      const pubRef = doc(db, 'publicEvaluations', evaluation.shareToken);
      const pubSnap = await getDoc(pubRef);
      if (pubSnap.exists() && pubSnap.data().status === 'open') {
        batch.update(pubRef, {
          status: 'closed',
          updatedAt: serverTimestamp(),
        });
      }
    }
    batch.update(doc(db, 'users', uid, 'evaluations', evaluation.id), {
      status: 'submitted',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Reopens a submitted (not yet reviewed) evaluation and its shareable link to collect
 * additional responses.
 */
export async function reopenEvaluationForResponses(
  uid: string,
  evaluation: OfficerEvaluation,
): Promise<void> {
  const path = `users/${uid}/evaluations/${evaluation.id}`;
  try {
    const batch = writeBatch(db);
    if (evaluation.shareToken && isValidShareTokenFormat(evaluation.shareToken)) {
      const pubRef = doc(db, 'publicEvaluations', evaluation.shareToken);
      const pubSnap = await getDoc(pubRef);
      if (pubSnap.exists() && pubSnap.data().status === 'closed') {
        batch.update(pubRef, {
          status: 'open',
          updatedAt: serverTimestamp(),
        });
      }
    }
    batch.update(doc(db, 'users', uid, 'evaluations', evaluation.id), {
      status: 'posted',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Public unauthenticated read for the anonymous evaluation page.
 */
export async function fetchPublicEvaluationBundle(token: string): Promise<{
  evaluation: PublicEvaluation;
  items: PublicEvaluationItem[];
} | null> {
  if (!isValidShareTokenFormat(token)) return null;
  const path = `publicEvaluations/${token}`;
  try {
    const evalSnap = await getDoc(doc(db, 'publicEvaluations', token));
    if (!evalSnap.exists()) return null;

    const itemsSnap = await getDocs(
      query(
        collection(db, 'publicEvaluations', token, 'items'),
        where('shareToken', '==', token),
        limit(150),
      ),
    );
    const items = itemsSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PublicEvaluationItem, 'id'>) }))
      .sort((a, b) => a.sortOrder - b.sortOrder);

    return {
      evaluation: evalSnap.data() as PublicEvaluation,
      items,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Anonymous unauthenticated submission. Appends a new immutable submission document
 * so multiple responders can fill out the same shareable link without colliding or
 * seeing each other's responses. Never collects or stores submitter identity.
 */
export async function submitAnonymousEvaluationResponse(
  token: string,
  ownerId: string,
  items: PublicEvaluationItem[],
): Promise<{
  submissionId: string;
  answeredCount: number;
  ratingCount: number;
  averageRating: number;
  submittedDate: string;
}> {
  const submissionId = generateSubmissionId();
  const path = `publicEvaluations/${token}/submissions/${submissionId}`;
  const summary = computeSubmissionSummary(items);
  const submittedDate = getTodayDateString();

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'publicEvaluations', token, 'submissions', submissionId), {
      ownerId,
      shareToken: token,
      answeredCount: summary.answeredCount,
      ratingCount: summary.ratingCount,
      averageRating: summary.averageRating,
      submittedDate,
      createdAt: serverTimestamp(),
    });

    for (const item of items) {
      batch.set(
        doc(db, 'publicEvaluations', token, 'submissions', submissionId, 'answers', item.sourceItemId),
        {
          ownerId,
          shareToken: token,
          submissionId,
          sourceItemId: item.sourceItemId,
          ratingValue:
            item.type === 'rating'
              ? Math.max(0, Math.min(5, Math.round(item.ratingValue || 0)))
              : 0,
          yesNoValue: item.type === 'yes_no' ? item.yesNoValue : 'unset',
          textValue:
            item.type === 'text' ? item.textValue.trim().slice(0, SCHEMA_LIMITS.EVAL_ANSWER_MAX) : '',
          createdAt: serverTimestamp(),
        },
      );
    }

    await batch.commit();
    return {
      submissionId,
      answeredCount: summary.answeredCount,
      ratingCount: summary.ratingCount,
      averageRating: summary.averageRating,
      submittedDate,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Fetches all private submissions (and their answers) stored under a coordinator's evaluation.
 */
export async function fetchPrivateEvaluationSubmissions(
  uid: string,
  evaluationId: string,
): Promise<EvaluationSubmissionWithAnswers[]> {
  const path = `users/${uid}/evaluations/${evaluationId}/submissions`;
  try {
    const subsSnap = await getDocs(
      query(
        collection(db, 'users', uid, 'evaluations', evaluationId, 'submissions'),
        where('ownerId', '==', uid),
        limit(300),
      ),
    );

    const results: EvaluationSubmissionWithAnswers[] = await Promise.all(
      subsSnap.docs.map(async (subDoc) => {
        const data = subDoc.data() as Omit<EvaluationSubmission, 'id'>;
        const ansSnap = await getDocs(
          query(
            collection(db, 'users', uid, 'evaluations', evaluationId, 'submissions', subDoc.id, 'answers'),
            where('ownerId', '==', uid),
            limit(150),
          ),
        );
        const answers: Record<string, EvaluationSubmissionAnswer> = {};
        for (const aDoc of ansSnap.docs) {
          const aData = aDoc.data() as Omit<EvaluationSubmissionAnswer, 'id'>;
          answers[aData.sourceItemId] = { id: aDoc.id, ...aData };
        }
        return { id: subDoc.id, ...data, answers };
      }),
    );

    return results.sort((a, b) => {
      const dateCmp = b.submittedDate.localeCompare(a.submittedDate);
      if (dateCmp !== 0) return dateCmp;
      return b.id.localeCompare(a.id);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Records an in-app evaluation response (named or anonymous) into the multi-response
 * submissions subcollection and recalculates evaluation aggregates.
 */
export async function recordInAppEvaluationSubmission(
  uid: string,
  evaluation: OfficerEvaluation,
  respondentName: string,
  items: EvaluationItem[],
  existingSubmissions: EvaluationSubmissionWithAnswers[],
  closeAfterSubmit: boolean,
): Promise<{
  submission: EvaluationSubmissionWithAnswers;
  allSubmissions: EvaluationSubmissionWithAnswers[];
  updatedEvaluation: OfficerEvaluation;
}> {
  const submissionId = generateSubmissionId();
  const path = `users/${uid}/evaluations/${evaluation.id}/submissions/${submissionId}`;
  const summary = computeSubmissionSummary(items);
  const submittedDate = getTodayDateString();
  const cleanName = respondentName.trim().slice(0, SCHEMA_LIMITS.GUARD_NAME_MAX) || 'Anonymous';

  const newAnswersMap: Record<string, EvaluationSubmissionAnswer> = {};
  const newSubmission: EvaluationSubmissionWithAnswers = {
    id: submissionId,
    ownerId: uid,
    evaluationId: evaluation.id,
    source: 'in_app',
    respondentName: cleanName,
    answeredCount: summary.answeredCount,
    ratingCount: summary.ratingCount,
    averageRating: summary.averageRating,
    submittedDate,
    answers: newAnswersMap,
  };

  for (const item of items) {
    newAnswersMap[item.id] = {
      id: item.id,
      ownerId: uid,
      evaluationId: evaluation.id,
      submissionId,
      sourceItemId: item.id,
      ratingValue:
        item.type === 'rating' ? Math.max(0, Math.min(5, Math.round(item.ratingValue || 0))) : 0,
      yesNoValue: item.type === 'yes_no' ? item.yesNoValue : 'unset',
      textValue:
        item.type === 'text' ? item.textValue.trim().slice(0, SCHEMA_LIMITS.EVAL_ANSWER_MAX) : '',
    };
  }

  const allSubmissions = [newSubmission, ...existingSubmissions];
  const agg = computeAggregateFromSubmissions(allSubmissions, items);
  const nextStatus = closeAfterSubmit ? 'submitted' : evaluation.status;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid, 'evaluations', evaluation.id, 'submissions', submissionId), {
      ownerId: uid,
      evaluationId: evaluation.id,
      source: 'in_app',
      respondentName: cleanName,
      answeredCount: summary.answeredCount,
      ratingCount: summary.ratingCount,
      averageRating: summary.averageRating,
      submittedDate,
      createdAt: serverTimestamp(),
    });

    for (const ans of Object.values(newAnswersMap)) {
      batch.set(
        doc(db, 'users', uid, 'evaluations', evaluation.id, 'submissions', submissionId, 'answers', ans.sourceItemId),
        {
          ownerId: uid,
          evaluationId: evaluation.id,
          submissionId,
          sourceItemId: ans.sourceItemId,
          ratingValue: ans.ratingValue,
          yesNoValue: ans.yesNoValue,
          textValue: ans.textValue,
          createdAt: serverTimestamp(),
        },
      );
    }

    if (closeAfterSubmit && evaluation.shareToken && isValidShareTokenFormat(evaluation.shareToken)) {
      const pubRef = doc(db, 'publicEvaluations', evaluation.shareToken);
      const pubSnap = await getDoc(pubRef);
      if (pubSnap.exists() && pubSnap.data().status === 'open') {
        batch.update(pubRef, {
          status: 'closed',
          updatedAt: serverTimestamp(),
        });
      }
    }

    batch.update(doc(db, 'users', uid, 'evaluations', evaluation.id), {
      status: nextStatus,
      responseCount: agg.responseCount,
      answeredCount: agg.answeredCount,
      ratingCount: agg.ratingCount,
      averageRating: agg.averageRating,
      submittedDate: agg.submittedDate,
      respondentName: agg.respondentName,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    return {
      submission: newSubmission,
      allSubmissions,
      updatedEvaluation: {
        ...evaluation,
        status: nextStatus,
        responseCount: agg.responseCount,
        answeredCount: agg.answeredCount,
        ratingCount: agg.ratingCount,
        averageRating: agg.averageRating,
        submittedDate: agg.submittedDate,
        respondentName: agg.respondentName,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Syncs all new anonymous submissions from /publicEvaluations/{token}/submissions
 * into the coordinator's private evaluation workspace and updates aggregate metrics.
 * Also imports a legacy single-response submission if one exists.
 */
export async function syncAnonymousResponsesToWorkspace(
  uid: string,
  evaluation: OfficerEvaluation,
  privateItems: EvaluationItem[],
  existingPrivateSubmissions?: EvaluationSubmissionWithAnswers[],
): Promise<{
  newlyImportedCount: number;
  submissions: EvaluationSubmissionWithAnswers[];
  updatedEvaluation?: OfficerEvaluation;
  publicLinkStatus?: PublicEvaluation['status'];
}> {
  const token = evaluation.shareToken || '';
  const currentSubs =
    existingPrivateSubmissions ?? (await fetchPrivateEvaluationSubmissions(uid, evaluation.id));

  if (!token || !isValidShareTokenFormat(token) || evaluation.status === 'reviewed') {
    return { newlyImportedCount: 0, submissions: currentSubs };
  }

  const pubRef = doc(db, 'publicEvaluations', token);
  const pubSnap = await getDoc(pubRef);
  if (!pubSnap.exists()) {
    return { newlyImportedCount: 0, submissions: currentSubs };
  }
  const pubEval = pubSnap.data() as PublicEvaluation;

  const path = `users/${uid}/evaluations/${evaluation.id}`;
  const existingIds = new Set(currentSubs.map((s) => s.id));
  const newlyImported: EvaluationSubmissionWithAnswers[] = [];

  try {
    const pubSubsSnap = await getDocs(
      query(
        collection(db, 'publicEvaluations', token, 'submissions'),
        where('ownerId', '==', uid),
        limit(300),
      ),
    );

    const newPubDocs = pubSubsSnap.docs.filter((d) => !existingIds.has(d.id));

    if (newPubDocs.length > 0) {
      for (const pubSubDoc of newPubDocs) {
        const pubData = pubSubDoc.data() as Omit<PublicEvaluationSubmission, 'id'>;
        const ansSnap = await getDocs(
          query(
            collection(db, 'publicEvaluations', token, 'submissions', pubSubDoc.id, 'answers'),
            where('ownerId', '==', uid),
            limit(150),
          ),
        );

        const answersMap: Record<string, EvaluationSubmissionAnswer> = {};
        const batch = writeBatch(db);

        batch.set(doc(db, 'users', uid, 'evaluations', evaluation.id, 'submissions', pubSubDoc.id), {
          ownerId: uid,
          evaluationId: evaluation.id,
          source: 'anonymous_link',
          respondentName: 'Anonymous',
          answeredCount: pubData.answeredCount,
          ratingCount: pubData.ratingCount,
          averageRating: pubData.averageRating,
          submittedDate: pubData.submittedDate,
          createdAt: serverTimestamp(),
        });

        for (const aDoc of ansSnap.docs) {
          const aData = aDoc.data() as Omit<PublicEvaluationSubmissionAnswer, 'id'>;
          batch.set(
            doc(db, 'users', uid, 'evaluations', evaluation.id, 'submissions', pubSubDoc.id, 'answers', aData.sourceItemId),
            {
              ownerId: uid,
              evaluationId: evaluation.id,
              submissionId: pubSubDoc.id,
              sourceItemId: aData.sourceItemId,
              ratingValue: aData.ratingValue,
              yesNoValue: aData.yesNoValue,
              textValue: aData.textValue,
              createdAt: serverTimestamp(),
            },
          );
          answersMap[aData.sourceItemId] = {
            id: aData.sourceItemId,
            ownerId: uid,
            evaluationId: evaluation.id,
            submissionId: pubSubDoc.id,
            sourceItemId: aData.sourceItemId,
            ratingValue: aData.ratingValue,
            yesNoValue: aData.yesNoValue,
            textValue: aData.textValue,
          };
        }

        await batch.commit();

        newlyImported.push({
          id: pubSubDoc.id,
          ownerId: uid,
          evaluationId: evaluation.id,
          source: 'anonymous_link',
          respondentName: 'Anonymous',
          answeredCount: pubData.answeredCount,
          ratingCount: pubData.ratingCount,
          averageRating: pubData.averageRating,
          submittedDate: pubData.submittedDate,
          answers: answersMap,
        });
      }
    } else if (
      pubEval.status === 'submitted' &&
      pubSubsSnap.empty &&
      !existingIds.has(`legacy_${token.slice(0, 16)}`)
    ) {
      // Backwards-compatible import for a pre-existing single-response shareable link
      const bundle = await fetchPublicEvaluationBundle(token);
      if (bundle) {
        const legacyId = `legacy_${token.slice(0, 16)}`;
        const answersMap: Record<string, EvaluationSubmissionAnswer> = {};
        const batch = writeBatch(db);
        const submittedDate = pubEval.submittedDate || getTodayDateString();

        batch.set(doc(db, 'users', uid, 'evaluations', evaluation.id, 'submissions', legacyId), {
          ownerId: uid,
          evaluationId: evaluation.id,
          source: 'anonymous_link',
          respondentName: 'Anonymous',
          answeredCount: pubEval.answeredCount,
          ratingCount: pubEval.ratingCount,
          averageRating: pubEval.averageRating,
          submittedDate,
          createdAt: serverTimestamp(),
        });

        for (const pi of bundle.items) {
          batch.set(
            doc(db, 'users', uid, 'evaluations', evaluation.id, 'submissions', legacyId, 'answers', pi.sourceItemId),
            {
              ownerId: uid,
              evaluationId: evaluation.id,
              submissionId: legacyId,
              sourceItemId: pi.sourceItemId,
              ratingValue: pi.ratingValue,
              yesNoValue: pi.yesNoValue,
              textValue: pi.textValue,
              createdAt: serverTimestamp(),
            },
          );
          answersMap[pi.sourceItemId] = {
            id: pi.sourceItemId,
            ownerId: uid,
            evaluationId: evaluation.id,
            submissionId: legacyId,
            sourceItemId: pi.sourceItemId,
            ratingValue: pi.ratingValue,
            yesNoValue: pi.yesNoValue,
            textValue: pi.textValue,
          };
        }

        await batch.commit();

        newlyImported.push({
          id: legacyId,
          ownerId: uid,
          evaluationId: evaluation.id,
          source: 'anonymous_link',
          respondentName: 'Anonymous',
          answeredCount: pubEval.answeredCount,
          ratingCount: pubEval.ratingCount,
          averageRating: pubEval.averageRating,
          submittedDate,
          answers: answersMap,
        });
      }
    }

    const mergedSubs = [...newlyImported, ...currentSubs].sort((a, b) => {
      const dateCmp = b.submittedDate.localeCompare(a.submittedDate);
      if (dateCmp !== 0) return dateCmp;
      return b.id.localeCompare(a.id);
    });

    if (newlyImported.length > 0) {
      const agg = computeAggregateFromSubmissions(mergedSubs, privateItems);
      await updateDoc(doc(db, 'users', uid, 'evaluations', evaluation.id), {
        responseCount: agg.responseCount,
        answeredCount: agg.answeredCount,
        ratingCount: agg.ratingCount,
        averageRating: agg.averageRating,
        submittedDate: agg.submittedDate,
        respondentName: agg.respondentName,
        updatedAt: serverTimestamp(),
      });

      return {
        newlyImportedCount: newlyImported.length,
        submissions: mergedSubs,
        publicLinkStatus: pubEval.status,
        updatedEvaluation: {
          ...evaluation,
          responseCount: agg.responseCount,
          answeredCount: agg.answeredCount,
          ratingCount: agg.ratingCount,
          averageRating: agg.averageRating,
          submittedDate: agg.submittedDate,
          respondentName: agg.respondentName,
        },
      };
    }

    return {
      newlyImportedCount: 0,
      submissions: mergedSubs,
      publicLinkStatus: pubEval.status,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
