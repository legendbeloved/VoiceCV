import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock fetch globally before importing the API module
const mockFetch = vi.fn();
global.fetch = mockFetch;

const { createApiClient } = await import('./api');
const {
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
} = createApiClient(mockFetch);

const TEST_TOKEN = 'test-jwt-token';

function resetFetch() {
  mockFetch.mockReset();
  mockFetch.mockImplementation(async () => {
    return new Response(JSON.stringify({ success: true, data: {} }), {
      status: 200,
    });
  });
}

beforeEach(() => {
  resetFetch();
});

afterEach(() => {
  mockFetch.mockReset();
});

describe('createApiClient', () => {
  describe('fetch is required', () => {
    it('should throw when fetch implementation is missing', async () => {
      const originalFetch = global.fetch;
      global.fetch = undefined as unknown as typeof fetch;
      try {
        const client = createApiClient(undefined as unknown as typeof fetch);
        await expect(
          client.generateCareerDocuments({ transcription: 'test' }, TEST_TOKEN),
        ).rejects.toThrow();
      } finally {
        global.fetch = originalFetch;
      }
    });
  });

  describe('authentication', () => {
    it('should throw when no token is provided', async () => {
      await expect(
        generateCareerDocuments({ transcription: 'test' }, null),
      ).rejects.toThrow('Authentication required');
    });

    it('should throw when token is empty string', async () => {
      await expect(
        generateCareerDocuments({ transcription: 'test' }, ''),
      ).rejects.toThrow('Authentication required');
    });

    it('should include Authorization header when token is provided', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { transcript: 'test' } }), {
          status: 200,
        }),
      );

      await generateCareerDocuments(
        { transcription: 'Hello world' },
        TEST_TOKEN,
      );

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/generate'),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: `Bearer ${TEST_TOKEN}`,
          }),
        }),
      );
    });
  });

  describe('invalid payloads', () => {
    it('should throw for missing transcription', async () => {
      await expect(
        generateCareerDocuments({} as any, TEST_TOKEN),
      ).rejects.toThrow('transcription is required');
    });

    it('should throw for empty transcription', async () => {
      await expect(
        generateCareerDocuments({ transcription: '   ' }, TEST_TOKEN),
      ).rejects.toThrow('transcription is required');
    });

    it('should allow empty transcription when audioBlob is present', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { transcript: 'test' } }), {
          status: 200,
        }),
      );

      const audioBlob = new Blob(['fake audio'], { type: 'audio/webm' });
      const result = await generateCareerDocuments(
        { transcription: '', audioBlob },
        TEST_TOKEN,
      );

      expect(result.success).toBe(true);
    });

    it('should throw for missing content in refine', async () => {
      await expect(
        refineDocument(
          { documentType: 'resume', content: '   ', action: 'stronger' },
          TEST_TOKEN,
        ),
      ).rejects.toThrow('content is required');
    });

    it('should throw for missing content in analyzeATSMatch', async () => {
      await expect(
        analyzeATSMatch('', 'job description', TEST_TOKEN),
      ).rejects.toThrow('resume is required');
    });

    it('should throw for missing content in personalizeCoverLetter', async () => {
      await expect(
        personalizeCoverLetter(
          { resume: '', jobDescription: 'jd' },
          TEST_TOKEN,
        ),
      ).rejects.toThrow('resume is required');
    });
  });

  describe('successful document generation', () => {
    it('should return parsed career assets on success', async () => {
      const mockResponse = {
        success: true,
        data: {
          transcript: 'I am a software engineer',
          resume: '# Software Engineer\n\n## Experience\n- Software Engineer at Tech Corp',
          coverLetter: 'Dear Hiring Manager,',
          linkedinBio: 'Software engineer with experience',
          strengths: ['Python', 'React'],
          keywords: ['software', 'engineer'],
          name: 'John Doe',
          role: 'Software Engineer',
          resumeScore: {
            overall: 85,
            clarity: 90,
            atsKeywords: 80,
            impact: 85,
            completeness: 85,
            notes: ['Great experience'],
          },
          missingInfoPrompts: ['What is your education?'],
        },
      };

      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify(mockResponse), { status: 200 }),
      );

      const result = await generateCareerDocuments(
        { transcription: 'I am a software engineer' },
        TEST_TOKEN,
      );

      expect(result.success).toBe(true);
      expect(result.data.transcript).toBe('I am a software engineer');
      expect(result.data.resume).toContain('Software Engineer');
      expect(result.data.name).toBe('John Doe');
    });

    it('should send correct request body for generate endpoint', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: {} }), {
          status: 200,
        }),
      );

      await generateCareerDocuments(
        {
          transcription: 'Test transcription',
          targetRole: 'Software Engineer',
          jobDescription: 'Looking for a dev',
          tone: 'professional',
          resumeTemplate: 'ats',
        },
        TEST_TOKEN,
      );

      const callArgs = mockFetch.mock.calls[0];
      const body = JSON.parse(callArgs[1].body as string);
      expect(body.transcription).toBe('Test transcription');
      expect(body.targetRole).toBe('Software Engineer');
      expect(body.jobDescription).toBe('Looking for a dev');
      expect(body.tone).toBe('professional');
      expect(body.resumeTemplate).toBe('ats');
    });
  });

  describe('process voice to documents (audio)', () => {
    it('should handle audio blob upload', async () => {
      const mockResponse = {
        success: true,
        data: {
          transcript: 'Audio transcription',
          resume: '# Resume',
          coverLetter: 'Cover letter',
          linkedinBio: 'Bio',
          strengths: [],
          keywords: [],
          name: 'Candidate',
          role: 'Role',
          resumeScore: { overall: 70, clarity: 70, atsKeywords: 70, impact: 70, completeness: 70, notes: [] },
          missingInfoPrompts: [],
        },
      };

      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify(mockResponse), { status: 200 }),
      );

      const audioBlob = new Blob(['fake audio'], { type: 'audio/webm' });
      const result = await generateCareerDocuments(
        { transcription: '', audioBlob },
        TEST_TOKEN,
      );

      expect(result.success).toBe(true);
      expect(result.data.transcript).toBe('Audio transcription');

      const callArgs = mockFetch.mock.calls[0];
      const formData = callArgs[1].body as FormData;
      expect(formData.get('audioBlob')).toBeInstanceOf(Blob);
    });

    it('should validate audio file size', async () => {
      const largeBlob = new Blob(new Array(6 * 1024 * 1024).fill(0), { type: 'audio/webm' });

      await expect(
        generateCareerDocuments({ transcription: 'test', audioBlob: largeBlob }, TEST_TOKEN),
      ).rejects.toThrow('audio file too large');
    });

    it('should validate audio file type', async () => {
      const invalidBlob = new Blob(['fake'], { type: 'text/plain' });

      await expect(
        generateCareerDocuments({ transcription: 'test', audioBlob: invalidBlob }, TEST_TOKEN),
      ).rejects.toThrow('unsupported audio type');
    });
  });

  describe('refineDocument', () => {
    it('should send refine request with correct body', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, revisedContent: 'Refined content' }), {
          status: 200,
        }),
      );

      const result = await refineDocument(
        { documentType: 'resume', content: 'Original content', action: 'stronger' },
        TEST_TOKEN,
      );

      expect(result.success).toBe(true);
      expect(result.revisedContent).toBe('Refined content');

      const callArgs = mockFetch.mock.calls[0];
      const body = JSON.parse(callArgs[1].body as string);
      expect(body.documentType).toBe('resume');
      expect(body.content).toBe('Original content');
      expect(body.action).toBe('stronger');
    });
  });

  describe('analyzeATSMatch', () => {
    it('should return ATS analysis', async () => {
      const mockAnalysis = {
        success: true,
        data: {
          matchScore: 85,
          matchedKeywords: ['React', 'TypeScript'],
          missingKeywords: ['Python', 'AWS'],
          suggestedRewrites: [],
          overallNotes: ['Good match'],
        },
      };

      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify(mockAnalysis), { status: 200 }),
      );

      const result = await analyzeATSMatch(
        'Resume content',
        'Job description',
        TEST_TOKEN,
      );

      expect(result.success).toBe(true);
      expect(result.data.matchScore).toBe(85);
      expect(result.data.matchedKeywords).toContain('React');
    });
  });

  describe('personalizeCoverLetter', () => {
    it('should return personalized cover letter', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { letter: 'Dear Hiring Manager' } }), {
          status: 200,
        }),
      );

      const result = await personalizeCoverLetter(
        { resume: 'Resume content', jobDescription: 'Job desc' },
        TEST_TOKEN,
      );

      expect(result.success).toBe(true);
    });
  });

  describe('parseLinkedInProfile', () => {
    it('should return parsed LinkedIn profile', async () => {
      const mockProfile = {
        success: true,
        data: {
          name: 'John Doe',
          headline: 'Software Engineer',
          summary: 'Experienced engineer',
          experience: [],
          education: [],
          skills: ['React'],
        },
      };

      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify(mockProfile), { status: 200 }),
      );

      const result = await parseLinkedInProfile('LinkedIn text', TEST_TOKEN);

      expect(result.success).toBe(true);
      expect(result.data.name).toBe('John Doe');
    });
  });

  describe('draftOutreach', () => {
    it('should return outreach draft', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { text: 'Outreach text' } }), {
          status: 200,
        }),
      );

      const result = await draftOutreach(
        {
          assets: {} as any,
          company: 'Tech Corp',
          role: 'Engineer',
          jobDescription: 'Job desc',
          kind: 'brief',
        },
        TEST_TOKEN,
      );

      expect(result.success).toBe(true);
      expect(result.data.text).toBe('Outreach text');
    });
  });

  describe('suggestCareerPath', () => {
    it('should return career path suggestions', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { currentRole: 'Engineer', suggestedRoles: [], overallAdvice: 'Advice' } }), {
          status: 200,
        }),
      );

      const result = await suggestCareerPath({} as any, TEST_TOKEN);

      expect(result.success).toBe(true);
      expect(result.data.currentRole).toBe('Engineer');
    });
  });

  describe('draftInterviewQuestions', () => {
    it('should return interview questions', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { questions: [{ question: 'Q1', hint: 'Hint1' }] } }), {
          status: 200,
        }),
      );

      const result = await draftInterviewQuestions(
        { role: 'Engineer', jobDescription: 'Job desc', resume: 'Resume' },
        TEST_TOKEN,
      );

      expect(result.success).toBe(true);
      expect(result.data.questions).toHaveLength(1);
    });
  });

  describe('scoreInterviewSession', () => {
    it('should return interview scores', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { clarity: 80, evidence: 75, missing: [], summary: 'Good' } }), {
          status: 200,
        }),
      );

      const result = await scoreInterviewSession('Transcript', 'Engineer', TEST_TOKEN);

      expect(result.success).toBe(true);
      expect(result.data.clarity).toBe(80);
    });
  });

  describe('applyMissingInfo', () => {
    it('should return updated documents', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { resume: 'Updated resume', coverLetter: 'Updated letter', linkedinBio: 'Updated bio' } }), {
          status: 200,
        }),
      );

      const result = await applyMissingInfo(
        { assets: {} as any, prompt: 'What is your degree?', answer: 'Computer Science' },
        TEST_TOKEN,
      );

      expect(result.success).toBe(true);
      expect(result.data.resume).toBe('Updated resume');
    });
  });

  describe('tailorDocumentsToJob', () => {
    it('should return tailored documents', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { resume: 'Tailored', coverLetter: 'Tailored letter', analysis: { matchScore: 90, matchedKeywords: [], missingKeywords: [], suggestedRewrites: [], overallNotes: [] } } }), {
          status: 200,
        }),
      );

      const result = await tailorDocumentsToJob(
        { assets: {} as any, jobDescription: 'Job desc' },
        TEST_TOKEN,
      );

      expect(result.success).toBe(true);
      expect(result.data.analysis.matchScore).toBe(90);
    });
  });

  describe('translateCareerDocuments', () => {
    it('should return translated documents', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { resume: 'Translated resume', coverLetter: 'Translated letter', linkedinBio: 'Translated bio' } }), {
          status: 200,
        }),
      );

      const result = await translateCareerDocuments(
        { assets: {} as any, language: 'Spanish' },
        TEST_TOKEN,
      );

      expect(result.success).toBe(true);
      expect(result.data.resume).toBe('Translated resume');
    });
  });

  describe('error handling', () => {
    it('should return safe error messages without leaking internals', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'Internal server error' }), { status: 500 }),
      );

      await expect(
        generateCareerDocuments({ transcription: 'test' }, TEST_TOKEN),
      ).rejects.toThrow('Generation failed');
    });

    it('should handle 401 unauthorized', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 }),
      );

      await expect(
        generateCareerDocuments({ transcription: 'test' }, TEST_TOKEN),
      ).rejects.toThrow('Authentication required');
    });

    it('should handle 429 rate limit', async () => {
      mockFetch.mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'Rate limit exceeded' }), { status: 429 }),
      );

      await expect(
        generateCareerDocuments({ transcription: 'test' }, TEST_TOKEN),
      ).rejects.toThrow('Rate limit exceeded');
    });

    it('should handle network errors gracefully', async () => {
      mockFetch.mockRejectedValueOnce(new TypeError('Network error'));

      await expect(
        generateCareerDocuments({ transcription: 'test' }, TEST_TOKEN),
      ).rejects.toThrow('Network error');
    });
  });
});
