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
} from './gemini';

const EDGE_FUNCTION_BASE =
  import.meta.env.VITE_SUPABASE_URL ||
  import.meta.env.SUPABASE_URL ||
  'https://voicecv.supabase.co/functions/v1';

const GENERATE_ENDPOINT = `${EDGE_FUNCTION_BASE}/generate-career-docs/generate`;
const REFINE_ENDPOINT = `${EDGE_FUNCTION_BASE}/generate-career-docs/refine`;

// Maximum audio file size: 5 MB
const MAX_AUDIO_SIZE = 5 * 1024 * 1024;

// Allowed audio MIME types
const ALLOWED_AUDIO_TYPES = [
  'audio/webm',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
  'audio/ogg',
  'audio/aac',
];

// Maximum text input length for document fields
const MAX_TEXT_LENGTH = 50000;

interface GenerateInput {
  transcription: string;
  targetRole?: string;
  jobDescription?: string;
  tone?: ToneStyle;
  resumeTemplate?: ResumeTemplate;
  audioBlob?: Blob | null;
}

interface RefineInput {
  documentType: DocumentType;
  content: string;
  action: RewriteAction;
}

interface GenerateResponse {
  success: boolean;
  data?: {
    transcript: string;
    resume: string;
    coverLetter: string;
    linkedinBio: string;
    strengths: string[];
    keywords: string[];
    name: string;
    role: string;
    resumeScore: ResumeScore;
    missingInfoPrompts: string[];
  };
  error?: string;
}

interface RefineResponse {
  success: boolean;
  revisedContent?: string;
  error?: string;
}

interface ATSResponse {
  success: boolean;
  data?: ATSAnalysis;
  error?: string;
}

interface GenericResponse {
  success: boolean;
  data?: any;
  error?: string;
}

/**
 * Create an API client that routes all AI generation through the Supabase Edge Function.
 * The client requires an auth token (Supabase JWT) for every request.
 */
export function createApiClient(fetchFn?: typeof fetch) {
  const fetch = fetchFn || globalThis.fetch;

  if (!fetch) {
    throw new Error('fetch is required');
  }

  async function request<T>(
    url: string,
    token: string | null,
    body: any,
    options?: { audioBlob?: Blob | null },
  ): Promise<T> {
    if (!token) {
      throw new Error('Authentication required');
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    };

    let bodyPayload: string | FormData;
    let isFormData = false;

    if (options?.audioBlob) {
      const formData = new FormData();
      formData.append('audioBlob', options.audioBlob);
      formData.append('transcription', body.transcription || '');
      if (body.targetRole) formData.append('targetRole', body.targetRole);
      if (body.jobDescription) formData.append('jobDescription', body.jobDescription);
      if (body.tone) formData.append('tone', body.tone);
      if (body.resumeTemplate) formData.append('resumeTemplate', body.resumeTemplate);
      bodyPayload = formData;
      isFormData = true;
    } else {
      // Validate text lengths
      const textFields = Object.values(body).filter(
        (v) => typeof v === 'string' && v.length > MAX_TEXT_LENGTH,
      );
      if (textFields.length > 0) {
        throw new Error('Input too long. Maximum text length is 50,000 characters.');
      }

      bodyPayload = JSON.stringify(body);
      headers['Content-Type'] = 'application/json';
    }

    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: bodyPayload,
    });

    if (!response.ok) {
      const errorBody = (await response.json().catch(() => ({}))) as { error?: string };
      const safeMessage =
        errorBody.error ||
        `Request failed with status ${response.status}`;
      // Never leak provider internals — return a generic safe message
      if (response.status === 401) {
        throw new Error('Authentication required');
      }
      if (response.status === 400) {
        throw new Error(safeMessage);
      }
      if (response.status === 429) {
        throw new Error('Rate limit exceeded. Please try again later.');
      }
      throw new Error('Generation failed. Please try again.');
    }

    return (await response.json()) as T;
  }

  function validateTranscription(transcription: string, hasAudioBlob: boolean): string {
    if (!hasAudioBlob && (!transcription || !transcription.trim())) {
      throw new Error('transcription is required');
    }
    return transcription.trim();
  }

  function validateContent(content: string): string {
    if (!content || !content.trim()) {
      throw new Error('content is required');
    }
    return content.trim();
  }

  function validateAudioBlob(blob: Blob | null | undefined): void {
    if (!blob) return;
    if (blob.size > MAX_AUDIO_SIZE) {
      throw new Error('audio file too large');
    }
    if (!ALLOWED_AUDIO_TYPES.includes(blob.type)) {
      throw new Error('unsupported audio type');
    }
  }

  // ── Public API ────────────────────────────────────────────────────────

  async function generateCareerDocuments(
    input: GenerateInput,
    token: string | null,
  ): Promise<GenerateResponse> {
    validateTranscription(input.transcription, Boolean(input.audioBlob));
    validateAudioBlob(input.audioBlob);
    return request<GenerateResponse>(GENERATE_ENDPOINT, token, input, {
      audioBlob: input.audioBlob || null,
    });
  }

  async function refineDocument(
    input: RefineInput,
    token: string | null,
  ): Promise<RefineResponse> {
    validateContent(input.content);
    return request<RefineResponse>(REFINE_ENDPOINT, token, input);
  }

  async function analyzeATSMatch(
    resume: string,
    jobDescription: string,
    token: string | null,
  ): Promise<ATSResponse> {
    if (!resume?.trim()) throw new Error('resume is required');
    if (!jobDescription?.trim()) throw new Error('jobDescription is required');
    return request<ATSResponse>(
      `${GENERATE_ENDPOINT}/analyze-ats`,
      token,
      { resume, jobDescription },
    );
  }

  async function personalizeCoverLetter(
    input: { resume: string; jobDescription: string; companyName?: string; tone?: ToneStyle },
    token: string | null,
  ): Promise<GenericResponse> {
    if (!input.resume?.trim()) throw new Error('resume is required');
    if (!input.jobDescription?.trim()) throw new Error('jobDescription is required');
    return request<GenericResponse>(
      `${GENERATE_ENDPOINT}/cover-letter`,
      token,
      input,
    );
  }

  async function parseLinkedInProfile(
    profileText: string,
    token: string | null,
  ): Promise<GenericResponse> {
    if (!profileText?.trim()) throw new Error('profileText is required');
    return request<GenericResponse>(
      `${GENERATE_ENDPOINT}/parse-linkedin`,
      token,
      { profileText },
    );
  }

  async function draftOutreach(
    input: {
      assets: any;
      company: string;
      role: string;
      jobDescription: string;
      kind: 'brief' | 'follow-up' | 'thank-you';
    },
    token: string | null,
  ): Promise<GenericResponse> {
    if (!input.company?.trim()) throw new Error('company is required');
    if (!input.role?.trim()) throw new Error('role is required');
    return request<GenericResponse>(
      `${GENERATE_ENDPOINT}/outreach`,
      token,
      input,
    );
  }

  async function suggestCareerPath(
    assets: CareerAssets,
    token: string | null,
  ): Promise<GenericResponse> {
    return request<GenericResponse>(
      `${GENERATE_ENDPOINT}/career-path`,
      token,
      assets,
    );
  }

  async function draftInterviewQuestions(
    input: { role: string; jobDescription: string; resume: string },
    token: string | null,
  ): Promise<GenericResponse> {
    if (!input.role?.trim()) throw new Error('role is required');
    if (!input.resume?.trim()) throw new Error('resume is required');
    return request<GenericResponse>(
      `${GENERATE_ENDPOINT}/interview-questions`,
      token,
      input,
    );
  }

  async function scoreInterviewSession(
    transcript: string,
    role: string,
    token: string | null,
  ): Promise<GenericResponse> {
    if (!transcript?.trim()) throw new Error('transcript is required');
    if (!role?.trim()) throw new Error('role is required');
    return request<GenericResponse>(
      `${GENERATE_ENDPOINT}/score-interview`,
      token,
      { transcript, role },
    );
  }

  async function applyMissingInfo(
    input: { assets: CareerAssets; prompt: string; answer: string },
    token: string | null,
  ): Promise<GenericResponse> {
    if (!input.prompt?.trim()) throw new Error('prompt is required');
    if (!input.answer?.trim()) throw new Error('answer is required');
    return request<GenericResponse>(
      `${GENERATE_ENDPOINT}/apply-missing-info`,
      token,
      input,
    );
  }

  async function tailorDocumentsToJob(
    input: {
      assets: CareerAssets;
      jobDescription: string;
      companyName?: string;
      targetRole?: string;
      tone?: ToneStyle;
    },
    token: string | null,
  ): Promise<GenericResponse> {
    if (!input.jobDescription?.trim()) throw new Error('jobDescription is required');
    return request<GenericResponse>(
      `${GENERATE_ENDPOINT}/tailor`,
      token,
      input,
    );
  }

  async function translateCareerDocuments(
    input: {
      assets: Pick<CareerAssets, 'resume' | 'coverLetter' | 'linkedinBio'>;
      language: string;
    },
    token: string | null,
  ): Promise<GenericResponse> {
    if (!input.language?.trim()) throw new Error('language is required');
    return request<GenericResponse>(
      `${GENERATE_ENDPOINT}/translate`,
      token,
      input,
    );
  }

  return {
    generateCareerDocuments,
    refineDocument,
    analyzeATSMatch,
    personalizeCoverLetter,
    parseLinkedInProfile,
    draftOutreach,
    suggestCareerPath,
    draftInterviewQuestions,
    scoreInterviewSession,
    applyMissingInfo,
    tailorDocumentsToJob,
    translateCareerDocuments,
  };
}

// Default client instance (uses global fetch)
export const apiClient = createApiClient();

export type {
  GenerateInput,
  RefineInput,
  GenerateResponse,
  RefineResponse,
  ATSResponse,
  GenericResponse,
};
