import type { SupabaseClient } from '@supabase/supabase-js';
import { createApiClient } from './api';
import type {
  CareerAssets,
  CareerPathSuggestion,
  ATSAnalysis,
  DocumentType,
  LinkedInProfile,
  ResumeScore,
  ResumeTemplate,
  RewriteAction,
  ToneStyle,
} from './gemini-types';

// Re-export types for backward compatibility
export type {
  CareerAssets,
  CareerPathSuggestion,
  ATSAnalysis,
  DocumentType,
  LinkedInProfile,
  ResumeScore,
  ResumeTemplate,
  RewriteAction,
  ToneStyle,
};

// Re-export the API client for advanced use cases
export { createApiClient, apiClient } from './api';

const api = createApiClient();

/**
 * Get the current Supabase auth token.
 * Returns null if not authenticated.
 */
async function getAuthToken(supabase: SupabaseClient | null): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

// ── Public API ────────────────────────────────────────────────────────

export async function processVoiceToDocuments(
  input: { audioBlob?: Blob | null; transcriptHint?: string; targetRole?: string; jobDescription?: string; tone?: ToneStyle; resumeTemplate?: ResumeTemplate },
  supabase: SupabaseClient | null,
): Promise<CareerAssets> {
  const token = await getAuthToken(supabase);
  const response = await api.generateCareerDocuments(
    {
      transcription: input.transcriptHint || '',
      targetRole: input.targetRole,
      jobDescription: input.jobDescription,
      tone: input.tone,
      resumeTemplate: input.resumeTemplate,
      audioBlob: input.audioBlob || null,
    },
    token,
  );

  if (!response.success) {
    throw new Error(response.error || 'Failed to generate documents');
  }

  const d = response.data!;
  return {
    transcript: d.transcript,
    resume: d.resume,
    coverLetter: d.coverLetter,
    linkedinBio: d.linkedinBio,
    strengths: d.strengths,
    keywords: d.keywords,
    resumeScore: d.resumeScore,
    missingInfoPrompts: d.missingInfoPrompts,
    name: d.name,
    role: d.role,
    extracted: {
      skills: [],
      experience: [],
      education: [],
      achievements: [],
    },
    contactInfo: {
      email: '',
      phone: '',
      location: '',
    },
  };
}

export async function refineCareerDocument({
  documentType,
  content,
  action,
  assets,
  tone = 'professional',
}: {
  documentType: DocumentType;
  content: string;
  action: RewriteAction;
  assets: CareerAssets;
  tone?: ToneStyle;
}, supabase: SupabaseClient | null): Promise<string> {
  const token = await getAuthToken(supabase);
  const response = await api.refineDocument(
    { documentType, content, action },
    token,
  );

  if (!response.success) {
    throw new Error(response.error || 'Failed to refine document');
  }

  return response.revisedContent || content;
}

export async function analyzeATSMatch(
  resume: string,
  jobDescription: string,
  supabase: SupabaseClient | null,
): Promise<ATSAnalysis> {
  const token = await getAuthToken(supabase);
  const response = await api.analyzeATSMatch(resume, jobDescription, token);

  if (!response.success) {
    throw new Error(response.error || 'ATS analysis failed');
  }

  return response.data!;
}

export async function personalizeCoverLetter({
  resume,
  jobDescription,
  companyName,
  tone = 'professional',
}: {
  resume: string;
  jobDescription: string;
  companyName?: string;
  tone?: ToneStyle;
}, supabase: SupabaseClient | null): Promise<string> {
  const token = await getAuthToken(supabase);
  const response = await api.personalizeCoverLetter(
    { resume, jobDescription, companyName, tone },
    token,
  );

  if (!response.success) {
    throw new Error(response.error || 'Cover letter generation failed');
  }

  return response.data?.letter || '';
}

export async function parseLinkedInProfile(
  profileText: string,
  supabase: SupabaseClient | null,
): Promise<LinkedInProfile> {
  const token = await getAuthToken(supabase);
  const response = await api.parseLinkedInProfile(profileText, token);

  if (!response.success) {
    throw new Error(response.error || 'Profile parsing failed');
  }

  const d = response.data || {};
  return {
    name: d.name || 'Candidate',
    headline: d.headline || '',
    summary: d.summary || '',
    experience: d.experience || [],
    education: d.education || [],
    skills: d.skills || [],
  };
}

export async function applyMissingInfo({
  assets,
  prompt,
  answer,
}: {
  assets: CareerAssets;
  prompt: string;
  answer: string;
}, supabase: SupabaseClient | null): Promise<Pick<CareerAssets, 'resume' | 'coverLetter' | 'linkedinBio'>> {
  const token = await getAuthToken(supabase);
  const response = await api.applyMissingInfo(
    { assets, prompt, answer },
    token,
  );

  if (!response.success) {
    throw new Error(response.error || 'Failed to apply missing info');
  }

  const d = response.data || {};
  return {
    resume: d.resume || assets.resume,
    coverLetter: d.coverLetter || assets.coverLetter,
    linkedinBio: d.linkedinBio || assets.linkedinBio,
  };
}

export async function tailorDocumentsToJob({
  assets,
  jobDescription,
  companyName,
  targetRole,
  tone = 'professional',
}: {
  assets: CareerAssets;
  jobDescription: string;
  companyName?: string;
  targetRole?: string;
  tone?: ToneStyle;
}, supabase: SupabaseClient | null): Promise<{ resume: string; coverLetter: string; analysis: ATSAnalysis }> {
  const token = await getAuthToken(supabase);
  const response = await api.tailorDocumentsToJob(
    { assets, jobDescription, companyName, targetRole, tone },
    token,
  );

  if (!response.success) {
    throw new Error(response.error || 'Failed to tailor documents');
  }

  const d = response.data || {};
  return {
    resume: d.resume || assets.resume,
    coverLetter: d.coverLetter || assets.coverLetter,
    analysis: d.analysis || {
      matchScore: 0,
      matchedKeywords: [],
      missingKeywords: [],
      suggestedRewrites: [],
      overallNotes: [],
    },
  };
}

export async function translateCareerDocuments({
  assets,
  language,
}: {
  assets: Pick<CareerAssets, 'resume' | 'coverLetter' | 'linkedinBio'>;
  language: string;
}, supabase: SupabaseClient | null): Promise<Pick<CareerAssets, 'resume' | 'coverLetter' | 'linkedinBio'>> {
  const token = await getAuthToken(supabase);
  const response = await api.translateCareerDocuments(
    { assets, language },
    token,
  );

  if (!response.success) {
    throw new Error(response.error || 'Translation failed');
  }

  const d = response.data || {};
  return {
    resume: d.resume || assets.resume,
    coverLetter: d.coverLetter || assets.coverLetter,
    linkedinBio: d.linkedinBio || assets.linkedinBio,
  };
}

export async function scoreInterviewSession(
  transcript: string,
  role: string,
  supabase: SupabaseClient | null,
): Promise<{ clarity: number; evidence: number; missing: string[]; summary: string }> {
  const token = await getAuthToken(supabase);
  const response = await api.scoreInterviewSession(transcript, role, token);

  if (!response.success) {
    throw new Error(response.error || 'Interview scoring failed');
  }

  const d = response.data || {};
  return {
    clarity: d.clarity || 0,
    evidence: d.evidence || 0,
    missing: d.missing || [],
    summary: d.summary || 'The session was scored.',
  };
}

export async function draftOutreach({
  assets,
  company,
  role,
  jobDescription,
  kind,
}: {
  assets: CareerAssets;
  company: string;
  role: string;
  jobDescription: string;
  kind: 'brief' | 'follow-up' | 'thank-you';
}, supabase: SupabaseClient | null): Promise<string> {
  const token = await getAuthToken(supabase);
  const response = await api.draftOutreach(
    { assets, company, role, jobDescription, kind },
    token,
  );

  if (!response.success) {
    throw new Error(response.error || 'Outreach draft failed');
  }

  return response.data?.text || '';
}

export async function draftInterviewQuestions({
  role,
  jobDescription,
  resume,
}: {
  role: string;
  jobDescription: string;
  resume: string;
}, supabase: SupabaseClient | null): Promise<Array<{ question: string; hint: string }>> {
  const token = await getAuthToken(supabase);
  const response = await api.draftInterviewQuestions(
    { role, jobDescription, resume },
    token,
  );

  if (!response.success) {
    throw new Error(response.error || 'Failed to generate interview questions');
  }

  const d = response.data || {};
  return (d.questions || [])
    .filter((item: any) => item.question)
    .map((item: any) => ({ question: item.question || '', hint: item.hint || '' }));
}

export async function suggestCareerPath(
  assets: CareerAssets,
  supabase: SupabaseClient | null,
): Promise<CareerPathSuggestion> {
  const token = await getAuthToken(supabase);
  const response = await api.suggestCareerPath(assets, token);

  if (!response.success) {
    throw new Error(response.error || 'Career path generation failed');
  }

  const d = response.data || {};
  return {
    currentRole: d.currentRole || assets.role,
    suggestedRoles: d.suggestedRoles || [],
    overallAdvice: d.overallAdvice || '',
  };
}
