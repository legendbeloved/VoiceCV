export type ToneStyle = 'professional' | 'warm' | 'executive' | 'confident' | 'creative';
export type ResumeTemplate = 'ats' | 'modern' | 'executive' | 'creative';
export type RewriteAction = 'stronger' | 'shorter' | 'more-human' | 'more-formal';
export type DocumentType = 'resume' | 'coverLetter' | 'linkedinBio';

export interface ResumeScore {
  overall: number;
  clarity: number;
  atsKeywords: number;
  impact: number;
  completeness: number;
  notes: string[];
}

export interface CareerAssets {
  transcript: string;
  resume: string;
  coverLetter: string;
  linkedinBio: string;
  interviewPrep?: string;
  strengths: string[];
  keywords: string[];
  resumeScore: ResumeScore;
  missingInfoPrompts: string[];
  name: string;
  role: string;
  extracted: {
    skills: string[];
    experience: string[];
    education: string[];
    achievements: string[];
  };
  contactInfo: {
    email: string;
    phone: string;
    location: string;
  };
}

export interface ATSAnalysis {
  matchScore: number;
  matchedKeywords: string[];
  missingKeywords: string[];
  suggestedRewrites: Array<{ bullet: string; suggestion: string }>;
  overallNotes: string[];
}

export interface LinkedInProfile {
  name: string;
  headline: string;
  summary: string;
  experience: Array<{ title: string; company: string; duration: string; description: string }>;
  education: Array<{ school: string; degree: string; field: string; year: string }>;
  skills: string[];
}

export interface CareerPathSuggestion {
  currentRole: string;
  suggestedRoles: Array<{
    title: string;
    matchScore: number;
    skillsRequired: string[];
    skillsGap: string[];
    recommendedCourses: Array<{ name: string; provider: string; url?: string }>;
    timeline: string;
  }>;
  overallAdvice: string;
}
