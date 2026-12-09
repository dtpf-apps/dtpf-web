import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../helpers/renderWithProviders';
import About from '../../src/views/pages/About';
import { experienceVars, facts } from '../../src/config/facts';
import { education, experience, tools } from '../../src/config/profile';
import { trackEvent } from '../../src/utils/analytics';

vi.mock('../../src/utils/analytics', () => ({
  trackEvent: vi.fn(),
  initAnalytics: vi.fn(),
}));

describe('About', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders name and profile initials', () => {
    renderWithProviders(<About />);
    expect(screen.getByText('David T. Pizarro Frick')).toBeInTheDocument();
    expect(screen.getByText('DP')).toBeInTheDocument();
  });

  it('renders one experience entry per job in profile.ts, with the two stages of the fashion SaaS', () => {
    renderWithProviders(<About />);
    const section = screen.getByRole('heading', { level: 2, name: 'Experience' }).parentElement!;
    expect(
      within(section)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent)
    ).toEqual(['Hub4Retail → Storaia', 'Software Developer', 'Full-Stack Developer', 'Earlier career']);
    expect(experience).toHaveLength(4);
    expect(
      within(section)
        .getAllByRole('heading', { level: 4 })
        .map((h) => h.textContent)
    ).toEqual(['Frontend Developer · Hub4Retail · 2023 — 2026', 'Full-Stack Developer · Storaia · 2026']);
  });

  it('dates every job as the résumé does: the SaaS job closed, Palmira in 2023', () => {
    renderWithProviders(<About />);
    expect(screen.getByText('Jul 2023 — Oct 2026 · Remote (Barcelona)')).toBeInTheDocument();
    expect(screen.getByText('2019 — Present')).toBeInTheDocument();
    expect(screen.getByText('Feb 2023 — Jun 2023')).toBeInTheDocument();
    expect(screen.getByText('2006 — 2022')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Jul 2023 — Present|Jun 2021/);
  });

  it('describes the work with the figures of each stage', () => {
    renderWithProviders(<About />);
    expect(
      screen.getByText(/more than twenty brands \(Lacoste, Levi’s, Camper, Ecoalf\)/)
    ).toBeInTheDocument();
    expect(screen.getByText(/author of more than 90% of the commits/)).toBeInTheDocument();
    expect(screen.getByText(/AI assistant \(AWS Bedrock, Claude\)/)).toBeInTheDocument();
    expect(screen.getByText(/people with dementia and Alzheimer’s/)).toBeInTheDocument();
    expect(screen.getByText('Palmira App')).toBeInTheDocument();
    expect(screen.getByText('Own projects')).toBeInTheDocument();
  });

  it('interpolates the measured census and platform figures into the own-projects entry', () => {
    renderWithProviders(<About />);
    const vars = experienceVars('en');
    expect(
      screen.getByText(
        new RegExp(
          `^${facts.apps.production} apps in production \\(${facts.apps.public} public\\).*more than ${vars.tests} automated tests`
        )
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText(new RegExp(`a ${vars.nodes}-node Proxmox cluster.*${vars.alertRules} alert rules`))
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\{\{|undefined|NaN/);
  });

  it('renders education and spoken languages', () => {
    renderWithProviders(<About />);
    const section = screen.getByRole('heading', { level: 2, name: 'Education' }).parentElement!;
    expect(
      within(section)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent)
    ).toEqual([
      'Master in Software Development (Full Stack)',
      'Vocational degree · Web Application Development (DAW)',
      'Vocational degree · Web Tools',
    ]);
    expect(within(section).getByText('Assembler Institute of Technology')).toBeInTheDocument();
    expect(within(section).getByText('2022 — 2023')).toBeInTheDocument();
    expect(education).toHaveLength(3);
    expect(screen.getByRole('heading', { level: 2, name: 'Spoken languages' })).toBeInTheDocument();
    expect(
      screen.getByText('Spanish (native) · Catalan (professional) · English (technical: reading and writing)')
    ).toBeInTheDocument();
  });

  it('renders one tools group per entry in profile.ts, with every item', () => {
    renderWithProviders(<About />);
    const section = screen.getByRole('heading', { level: 2, name: 'Tools' }).parentElement!;
    expect(
      within(section)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent)
    ).toEqual([
      'Languages',
      'Frontend',
      'Backend',
      'AI & inference',
      'Platform & DevOps',
      'Quality',
      'Security',
    ]);
    for (const item of tools.flatMap((group) => group.items)) {
      expect(within(section).getByText(item)).toBeInTheDocument();
    }
  });

  it('names the stack of the SaaS job and the self-hosted inference models', () => {
    renderWithProviders(<About />);
    for (const item of [
      'Next.js 15',
      'NestJS',
      'PostgreSQL (Prisma)',
      'Terraform',
      'Whisper',
      'Gitea Actions',
    ]) {
      expect(screen.getByText(item)).toBeInTheDocument();
    }
  });

  it('links to the LinkedIn profile and to GitHub', () => {
    renderWithProviders(<About />);
    const links = screen.getAllByRole('link');
    const linkedin = links.find((l) => l.getAttribute('href')?.includes('linkedin'));
    const github = links.find((l) => l.getAttribute('href')?.includes('github'));
    expect(linkedin).toHaveAttribute('href', 'https://www.linkedin.com/in/david-thomas-pizarro-frick');
    expect(github).toBeDefined();
  });

  it('renders bio paragraphs with the measured app census', () => {
    renderWithProviders(<About />);
    expect(screen.getByText(/led the frontend of its two portals/)).toBeInTheDocument();
    expect(
      screen.getByText(
        new RegExp(
          `build and run ${facts.apps.production} apps in production on my own \\(${facts.apps.public} public\\)`
        )
      )
    ).toBeInTheDocument();
    expect(screen.getByText(/taking an idea from zero/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/real users|engineer at Storaia/);
  });

  it('shows role, location and availability', () => {
    renderWithProviders(<About />);
    expect(screen.getByText('Senior Full-Stack Engineer')).toBeInTheDocument();
    expect(screen.getByText('Mallorca, Spain')).toBeInTheDocument();
    expect(
      screen.getByText('Open to offers and freelance projects · remote or hybrid from Mallorca')
    ).toBeInTheDocument();
  });

  it('clicking LinkedIn tracks about:linkedin event', async () => {
    const user = userEvent.setup();
    renderWithProviders(<About />);
    const linkedinLink = screen
      .getAllByRole('link')
      .find((l) => l.getAttribute('href')?.includes('linkedin'));
    await user.click(linkedinLink!);
    expect(trackEvent).toHaveBeenCalledWith('about:linkedin');
  });

  it('clicking GitHub tracks about:github event', async () => {
    const user = userEvent.setup();
    renderWithProviders(<About />);
    const githubLink = screen.getAllByRole('link').find((l) => l.getAttribute('href')?.includes('github'));
    await user.click(githubLink!);
    expect(trackEvent).toHaveBeenCalledWith('about:github');
  });

  it('links to the CV in the current language and tracks about:cv', async () => {
    const user = userEvent.setup();
    const { unmount } = renderWithProviders(<About />, { route: '/about' });
    const link = screen.getByRole('link', { name: 'Résumé' });
    expect(link).toHaveAttribute('href', '/cv');
    await user.click(link);
    expect(trackEvent).toHaveBeenCalledWith('about:cv');
    unmount();

    renderWithProviders(<About />, { route: '/en/about' });
    expect(screen.getByRole('link', { name: 'Résumé' })).toHaveAttribute('href', '/en/cv');
  });
});
