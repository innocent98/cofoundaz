import { describe, expect, it } from 'vitest';
import { ideaCoachHref, missionActionHref, shouldOfferIdeaCoach } from './idea-brief';
import { notificationHref } from '@/hooks/useNotifications';
// Verbatim live captures (cofoundaz-api e2e/_captures/idea_brief_c/).
import missionWithNudge from './__fixtures__/idea-brief-c/mission_today_with_nudge.json';
import notificationsTm from './__fixtures__/idea-brief-c/notifications_team_member.json';

describe('D-IDEA-1 post-onboarding offer', () => {
  it('offers for stage idea or validation, whatever the one-liner', () => {
    const long = 'a one liner that is clearly much longer than twelve words so it would not qualify on its own';
    expect(shouldOfferIdeaCoach('idea', long)).toBe(true);
    expect(shouldOfferIdeaCoach('validation', long)).toBe(true);
    expect(shouldOfferIdeaCoach('growth', long)).toBe(false);
  });
  it('offers for a one-liner under 12 words at any stage', () => {
    expect(shouldOfferIdeaCoach('growth', 'Placeholder: an app for market traders')).toBe(true);
    expect(shouldOfferIdeaCoach('growth', 'one two three four five six seven eight nine ten eleven twelve')).toBe(false);
    expect(shouldOfferIdeaCoach('growth', '')).toBe(true);
  });
});

describe('mission nudge deep link', () => {
  it('maps the captured `action` to the coach with focus; null action has no link', () => {
    const [nudge, ordinary] = missionWithNudge.data.tasks as Array<{ action: unknown }>;
    expect(missionActionHref(nudge.action)).toBe('/business-builder/idea-brief/coach?focus=customer');
    expect(missionActionHref(ordinary.action)).toBeNull();
  });
  it('ignores an unknown focus', () => {
    expect(ideaCoachHref({ focus: 'pricing' })).toBe('/business-builder/idea-brief/coach');
  });
});

describe('idea_brief.all_clear notification', () => {
  it('opens the Idea Brief', () => {
    const row = (notificationsTm.data.notifications as Array<{ type: string; data: Record<string, unknown> }>).find(
      (n) => n.type === 'idea_brief.all_clear',
    )!;
    expect(notificationHref(row.type, row.data)).toBe('/business-builder/idea-brief');
  });
});
