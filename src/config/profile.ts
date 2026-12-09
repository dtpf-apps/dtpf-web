/**
 * Career data shown on both the About page and the printable CV. Kept in one place so the two
 * pages can never disagree about a role, a date or a tool; every text is an i18n key except
 * tool names, which are product names and stay as written.
 */

/** One period inside an entry that spans several roles at the same employer. */
export interface ExperienceStage {
  roleKey: string;
  periodKey: string;
  bulletKeys: string[];
}

export interface ExperienceEntry {
  id: string;
  /** The entry's heading. With `orgKey` it reads "<title> · <org>". */
  titleKey: string;
  orgKey?: string;
  periodKey: string;
  /** One paragraph under the heading: what the company or the period was. */
  contextKey?: string;
  bulletKeys?: string[];
  stages?: ExperienceStage[];
}

export interface EducationEntry {
  titleKey: string;
  /** School names are proper nouns and stay as written. */
  school: string;
  period: string;
}

export interface ToolGroup {
  titleKey: string;
  items: string[];
}

const bullets = (prefix: string, count: number): string[] =>
  Array.from({ length: count }, (_, i) => `${prefix}_${i + 1}`);

export const experience: ExperienceEntry[] = [
  {
    id: 'fashion-saas',
    titleKey: 'exp_fashion_title',
    periodKey: 'exp_fashion_period',
    contextKey: 'exp_fashion_context',
    stages: [
      {
        roleKey: 'exp_hub4retail_role',
        periodKey: 'exp_hub4retail_period',
        bulletKeys: bullets('exp_hub4retail', 4),
      },
      {
        roleKey: 'exp_storaia_role',
        periodKey: 'exp_storaia_period',
        bulletKeys: bullets('exp_storaia', 4),
      },
    ],
  },
  {
    id: 'own-projects',
    titleKey: 'exp_own_title',
    orgKey: 'exp_own_org',
    periodKey: 'exp_own_period',
    bulletKeys: bullets('exp_own', 4),
  },
  {
    id: 'palmira',
    titleKey: 'exp_palmira_title',
    orgKey: 'exp_palmira_org',
    periodKey: 'exp_palmira_period',
    bulletKeys: bullets('exp_palmira', 1),
  },
  {
    id: 'earlier',
    titleKey: 'exp_earlier_title',
    periodKey: 'exp_earlier_period',
    contextKey: 'exp_earlier_context',
  },
];

export const education: EducationEntry[] = [
  { titleKey: 'edu_master', school: 'Assembler Institute of Technology', period: '2022 — 2023' },
  { titleKey: 'edu_daw', school: 'Muévete Formación', period: '2019 — 2020' },
  { titleKey: 'edu_web_tools', school: 'Muévete Formación', period: '2018 — 2019' },
];

export const tools: ToolGroup[] = [
  {
    titleKey: 'about_tools_languages',
    items: ['TypeScript', 'JavaScript', 'SQL', 'Python', 'Bash', 'HTML', 'CSS'],
  },
  {
    titleKey: 'about_tools_frontend',
    items: [
      'React 19',
      'Next.js 15',
      'Vite',
      'Tailwind CSS',
      'Ant Design',
      'SCSS',
      'PWA',
      'React Native',
      'Capacitor',
      'i18next',
    ],
  },
  {
    titleKey: 'about_tools_backend',
    items: [
      'Node.js',
      'Express',
      'NestJS',
      'MongoDB (Mongoose)',
      'PostgreSQL (Prisma)',
      'Redis',
      'Socket.IO',
      'Event sourcing',
    ],
  },
  {
    titleKey: 'about_tools_ai',
    items: ['Claude Code', 'MCP', 'RAG', 'AWS Bedrock', 'llama.cpp', 'Whisper', 'pyannote'],
  },
  {
    titleKey: 'about_tools_platform',
    items: [
      'AWS',
      'Terraform',
      'Linux',
      'Docker',
      'Proxmox',
      'GitHub Actions',
      'Gitea Actions',
      'Prometheus',
      'Grafana',
      'Loki',
    ],
  },
  {
    titleKey: 'about_tools_quality',
    items: ['Vitest', 'Jest', 'Playwright', 'Testing Library', 'TDD'],
  },
  {
    titleKey: 'about_tools_security',
    items: ['WebAuthn', 'OAuth', 'JWT', 'Signed URLs', 'AES-256-GCM'],
  },
];
