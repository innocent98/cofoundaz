/**
 * Help copy for every hub sub-tab, keyed by the tab's link href.
 *
 * Shown when a founder hovers, focuses or taps the small help icon on a tab chip
 * (components/hub-tab-hint.tsx). One plain sentence per tab, at most about 18 words,
 * no em or en dashes. Edit the wording here; every hub picks it up.
 *
 * Hidden modules (Marketplace, Investor Readiness, Funding) are left out on purpose.
 */
export const HUB_TAB_HINTS: Record<string, string> = {
  // Validation Hub
  '/validation': 'See at a glance which of your assumptions are proven, disproven or still untested.',
  '/validation/smoke-tests': 'Put a simple landing page online to see if real people sign up before you build.',
  '/validation/scripts': 'Get an interview script written for you, built around the assumptions you most need to test.',
  '/validation/interviews': 'Write down what people told you in customer interviews, so their answers are not lost.',
  '/validation/surveys': 'Send a short survey link to many people at once and see their answers add up.',
  '/validation/assumptions': 'List the things that must be true for your idea to work, and track which ones you have proven.',
  '/validation/mvp': 'Collect feedback on your first product in one place and let AI group it into common themes.',

  // Finance Hub
  '/finance': 'See how much cash you have, how fast you spend it, and every money movement in one list.',
  '/finance/runway': 'See how many months your cash will last under good, normal and bad scenarios.',
  '/finance/budgets': 'Set a monthly spending limit for each category and see how close you are to it.',
  '/finance/invoices': 'Create and send invoices to customers, with a pay link and automatic reminders when they are late.',
  '/finance/expenses': 'Record what your business spends, with receipts, so you know where the money goes.',
  '/finance/model': 'Let AI build your income statement, balance sheet and cash flow forecast, then export it.',
  '/finance/integrations': 'Connect Paystack, Flutterwave or your bank so payments flow in without typing them.',

  // Marketing Hub
  '/marketing': 'A quick summary of your posts this week, running campaigns and fresh content ideas.',
  '/marketing/calendar': 'Plan and schedule your social posts on a calendar so you post regularly.',
  '/marketing/campaigns': 'Group your posts and budget around one goal, like a launch, and track how it does.',
  '/marketing/copy': 'Let AI write headlines, captions and product descriptions you can edit and schedule.',
  '/marketing/channels': 'Compare where you promote your business, like Instagram or email, and note which ones work.',
  '/marketing/seo': 'Track the search words you want to be found for on Google and how you rank.',
  '/marketing/segments': 'Split your audience into groups, like where they found you, to target them better.',
  '/marketing/analytics': 'Record and compare your marketing numbers by channel or campaign to see what is working.',

  // Sales Hub
  '/sales': 'Follow every deal from first contact to won or lost, and see what revenue to expect.',
  '/sales/leads': 'Keep a list of people who might buy, import them from a spreadsheet and follow up.',
  '/sales/accounts': 'Keep track of the companies you sell to and who on your team owns each one.',
  '/sales/sequences': 'Set up a series of follow-up emails that go out automatically to your leads.',
  '/sales/coach': 'Practise sales conversations with AI and prepare for real calls with your deals in mind.',
  '/sales/analytics': 'See how deals move through your pipeline, how long they take and who closes them.',

  // Business Builder
  '/business-builder/idea-brief': 'Describe your idea clearly in one place; every other tool here builds on it.',
  '/business-builder': 'See all your business planning tools and which ones still need work.',
  '/business-builder/business-model-canvas': 'Map how your business works on one page: customers, value, channels, costs and income.',
  '/business-builder/lean-canvas': 'A one-page plan for an early idea: the problem, your solution and how you will win.',
  '/business-builder/mission-vision': 'Write why your company exists and where it is headed, with AI help on the wording.',
  '/business-builder/value-proposition': 'Match what your customers need with what your product gives them.',
  '/business-builder/personas': 'Describe your typical customers, their goals and frustrations, so you build for real people.',
  '/business-builder/pricing': 'Decide how to price your product, with AI suggestions based on your business.',
  '/business-builder/revenue-model': 'List the ways your business makes money and estimate how much each could bring in.',
  '/business-builder/competitive-analysis': 'List your competitors and see where you stand against them on a simple map.',
  '/business-builder/swot': 'Write down your strengths, weaknesses, opportunities and threats to plan your next moves.',
  '/business-builder/plan': 'Turn everything you have built here into a full business plan written by AI.',

  // Analytics & Reports
  '/analytics-reports': 'See how the whole business is doing, with live numbers from every hub for a chosen period.',
  '/analytics-reports/saved': 'Build reports you can run again, share with your team and export.',
  '/analytics-reports/exports': 'Download your reports and data as PDF or Excel files to share outside the app.',

  // Academy
  '/academy': 'Courses and guides picked for the stage your startup is at right now.',
  '/academy/courses': 'Browse every course and filter by your startup stage and level.',
  '/academy/paths': 'Follow a set of courses in order to learn one big topic step by step.',
  '/academy/articles': 'Short reads you can finish in a few minutes on common founder questions.',
  '/academy/certificates': 'See the certificates you have earned, download them or add them to LinkedIn.',

  // AI Co-Founder
  '/ai': 'Chat with your AI co-founder about any part of your business and get advice.',
  '/ai/suggestions': 'Ideas the AI has for your next steps, based on what you have been doing.',
  '/ai/history': 'Find, reopen or delete your past conversations with the AI.',
  '/ai/agents': 'Meet the AI specialists, like marketing or finance experts, that you can work with.',
  '/ai/settings': 'See how much AI you have used and choose how the AI behaves.',

  // Assessment
  '/assessment': 'Answer questions about your startup to see where it is strong and what to fix next.',
  '/assessment/in-progress': 'Pick up the assessment you started and finish it.',
  '/assessment/results': 'Look back at your past assessments, your answers and what changed since last time.',
  '/assessment/compare': 'Compare two assessments side by side to see where you have improved.',

  // Health Score
  '/health': 'A score showing how healthy your startup is across five areas, and why.',
  '/health/dimensions/product': 'Look into one area of your score, what pulls it up or down, and the target for your stage.',
  '/health/history': 'See how your health score has changed over time.',
  '/health/benchmarks': 'Compare your score with similar startups, without seeing who they are.',
  '/health/recommendations': 'The actions most likely to raise your score, ranked by how much they help.',

  // Daily Mission
  '/mission': 'Your few tasks for today, picked from your roadmap so you always know what to do next.',
  '/mission/upcoming': 'Tasks coming up next, including any carried over from earlier days.',
  '/mission/completed': 'Everything you have finished, so you can see your progress.',
  '/mission/streaks': 'See how many days in a row you have completed your mission.',
  '/mission/settings': 'Choose when your daily mission arrives and how it works for you.',

  // Roadmap
  '/roadmap': 'See your plan on a timeline, with phases and milestones by week, month or quarter.',
  '/roadmap/kanban': 'Move tasks between columns like To do, Doing and Done as you work.',
  '/roadmap/milestones': 'List the big goals on your roadmap, their status and what each one depends on.',
  '/roadmap/dependencies': 'Mark which tasks must finish before others can start.',
  '/roadmap/templates': 'Start from a ready-made roadmap for common startup plans instead of a blank page.',
  '/roadmap/replan': 'When you fall behind, let AI suggest new dates for your milestones that you can accept.',

  // Legal
  '/legal': 'A step by step checklist for registering your company, with typical timing and fees.',
  '/legal/templates': 'Create a contract from a template by filling a short form; AI checks the draft.',
  '/legal/review': 'Upload a contract and get a plain-language summary that flags unusual or risky terms.',
  '/legal/ip': 'Keep a record of your trademarks, patents and other ideas you own.',
  '/legal/compliance': 'Track filing deadlines like tax and annual returns, with reminders before they are due.',
  '/legal/requests': 'Ask a legal advisor to review a document and follow the request.',

  // Documents
  '/documents': 'All your company documents in one place: upload, write, share and send for signing.',
  '/documents/templates': 'Start a document from a template; AI fills in the parts it knows about your business.',
  '/documents/signatures': 'Send a PDF for electronic signature and see who has opened and signed it.',
  '/documents/shared': 'Documents you have shared with other people, and who can still see them.',
  '/documents/shared-with-me': 'Documents other people have shared with you.',

  // Calendar
  '/calendar': 'Your meetings, milestones, deadlines and posts together on one calendar.',
  '/calendar/milestones': 'Your roadmap milestones by date, so you can see what is due when.',
  '/calendar/meetings': 'Set up meetings with your team or others and read AI summaries afterwards.',
  '/calendar/reminders': 'Choose how long before a meeting or deadline you get a reminder.',
  '/calendar/sync': 'Connect your Google Calendar so your events show up in both places.',
};

/** The help sentence for a hub tab's href, or undefined when that tab has none. */
export function hubTabHint(href: string): string | undefined {
  return HUB_TAB_HINTS[href];
}
