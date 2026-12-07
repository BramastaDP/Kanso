import { PrismaClient, ProjectStatus, RecurrenceRule } from "@prisma/client";

const prisma = new PrismaClient();

function startOfTodayUtc(offsetDays = 0): Date {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offsetDays, 9, 0, 0)
  );
}

async function main() {
  console.log("Seeding Kanso database...");

  // 1. Default Workspaces (strict isolation: Work vs Personal)
  const workWorkspace = await prisma.workspace.upsert({
    where: { slug: "work" },
    update: {
      name: "Work",
      themeColor: "#3B82F6",
    },
    create: {
      id: "ws_work",
      name: "Work",
      slug: "work",
      themeColor: "#3B82F6",
    },
  });

  const personalWorkspace = await prisma.workspace.upsert({
    where: { slug: "personal" },
    update: {
      name: "Personal",
      themeColor: "#10B981",
    },
    create: {
      id: "ws_personal",
      name: "Personal",
      slug: "personal",
      themeColor: "#10B981",
    },
  });

  // 2. Sample Projects — Work
  const workLaunchProject = await prisma.project.upsert({
    where: { id: "proj_work_launch" },
    update: {
      name: "Q4 Product Launch",
      color: "#3B82F6",
      status: ProjectStatus.active,
    },
    create: {
      id: "proj_work_launch",
      workspaceId: workWorkspace.id,
      name: "Q4 Product Launch",
      color: "#3B82F6",
      status: ProjectStatus.active,
    },
  });

  const workPlatformProject = await prisma.project.upsert({
    where: { id: "proj_work_platform" },
    update: {
      name: "Platform Architecture",
      color: "#60A5FA",
      status: ProjectStatus.active,
    },
    create: {
      id: "proj_work_platform",
      workspaceId: workWorkspace.id,
      name: "Platform Architecture",
      color: "#60A5FA",
      status: ProjectStatus.active,
    },
  });

  await prisma.project.upsert({
    where: { id: "proj_work_legacy" },
    update: {
      name: "Q3 Billing Migration",
      color: "#64748B",
      status: ProjectStatus.archived,
    },
    create: {
      id: "proj_work_legacy",
      workspaceId: workWorkspace.id,
      name: "Q3 Billing Migration",
      color: "#64748B",
      status: ProjectStatus.archived,
    },
  });

  // 3. Sample Projects — Personal
  const personalHealthProject = await prisma.project.upsert({
    where: { id: "proj_personal_health" },
    update: {
      name: "Health & Training",
      color: "#10B981",
      status: ProjectStatus.active,
    },
    create: {
      id: "proj_personal_health",
      workspaceId: personalWorkspace.id,
      name: "Health & Training",
      color: "#10B981",
      status: ProjectStatus.active,
    },
  });

  const personalReadingProject = await prisma.project.upsert({
    where: { id: "proj_personal_reading" },
    update: {
      name: "Reading & Learning",
      color: "#34D399",
      status: ProjectStatus.active,
    },
    create: {
      id: "proj_personal_reading",
      workspaceId: personalWorkspace.id,
      name: "Reading & Learning",
      color: "#34D399",
      status: ProjectStatus.active,
    },
  });

  // 4. Sample Notes — Work (2 Inbox items + 1 Pinned Project Note)
  const workLaunchNote = await prisma.note.upsert({
    where: { id: "note_work_launch_checklist" },
    update: {
      title: "Launch Readiness Checklist",
      isInbox: false,
      isPinned: true,
      projectId: workLaunchProject.id,
    },
    create: {
      id: "note_work_launch_checklist",
      workspaceId: workWorkspace.id,
      projectId: workLaunchProject.id,
      title: "Launch Readiness Checklist",
      contentMd: [
        "# Q4 Launch Readiness",
        "",
        "Core milestones before public announcement:",
        "",
        "- [x] Finalize onboarding copy and dark mode screenshots",
        "- [ ] Run load test against checkout & webhook endpoints",
        "- [ ] Verify zero-downtime Prisma migration script",
        "",
        "## Rollback Plan",
        "Keep feature flag `launch_v2_enabled` ready for instant toggle.",
      ].join("\n"),
      isInbox: false,
      isPinned: true,
    },
  });

  await prisma.note.upsert({
    where: { id: "note_work_inbox_ratelimit" },
    update: {
      title: "API rate limiting ideas from standup",
      isInbox: true,
    },
    create: {
      id: "note_work_inbox_ratelimit",
      workspaceId: workWorkspace.id,
      projectId: null,
      title: "API rate limiting ideas from standup",
      contentMd: [
        "Quick capture from morning sync:",
        "",
        "- Sliding window per workspace token instead of IP-only",
        "- Return `Retry-After` and `X-RateLimit-Remaining` headers",
        "- Move this to **Platform Architecture** once RFC is drafted",
      ].join("\n"),
      isInbox: true,
      isPinned: false,
    },
  });

  await prisma.note.upsert({
    where: { id: "note_work_inbox_onboarding" },
    update: {
      title: "Customer call: SSO setup friction",
      isInbox: true,
    },
    create: {
      id: "note_work_inbox_onboarding",
      workspaceId: workWorkspace.id,
      projectId: null,
      title: "Customer call: SSO setup friction",
      contentMd: [
        "Feedback from enterprise pilot:",
        "",
        "- SAML metadata URL auto-discovery would save 15 minutes during setup",
        "- Need clearer error message when ACS URL mismatches",
      ].join("\n"),
      isInbox: true,
      isPinned: false,
    },
  });

  // 5. Sample Notes — Personal (2 Inbox items + 1 Pinned Project Note)
  const personalTrainingNote = await prisma.note.upsert({
    where: { id: "note_personal_marathon" },
    update: {
      title: "Half-Marathon Training Plan",
      isInbox: false,
      isPinned: true,
      projectId: personalHealthProject.id,
    },
    create: {
      id: "note_personal_marathon",
      workspaceId: personalWorkspace.id,
      projectId: personalHealthProject.id,
      title: "Half-Marathon Training Plan",
      contentMd: [
        "# Weekly Running Split",
        "",
        "- **Tue:** 6 km Zone 2 easy pace",
        "- **Thu:** 8 km tempo intervals (4x1 km @ 4:45/km)",
        "- **Sat:** 14 km long run + electrolytes",
        "",
        "> Focus on consistent sleep (7.5h+) and 10 min mobility after every run.",
      ].join("\n"),
      isInbox: false,
      isPinned: true,
    },
  });

  await prisma.note.upsert({
    where: { id: "note_personal_inbox_tokyo" },
    update: {
      title: "Autumn Kyoto & Tokyo coffee spots",
      isInbox: true,
    },
    create: {
      id: "note_personal_inbox_tokyo",
      workspaceId: personalWorkspace.id,
      projectId: null,
      title: "Autumn Kyoto & Tokyo coffee spots",
      contentMd: [
        "Places recommended by friends:",
        "",
        "- Koffee Mameya (Omotesando)",
        "- Weekenders Coffee (Kyoto)",
        "- Book Shinkansen seats 3 weeks in advance",
      ].join("\n"),
      isInbox: true,
      isPinned: false,
    },
  });

  await prisma.note.upsert({
    where: { id: "note_personal_inbox_book" },
    update: {
      title: "Book highlights — The Pragmatic Programmer",
      isInbox: true,
    },
    create: {
      id: "note_personal_inbox_book",
      workspaceId: personalWorkspace.id,
      projectId: null,
      title: "Book highlights — The Pragmatic Programmer",
      contentMd: [
        "Key ideas worth revisiting:",
        "",
        "- Tracer bullets beat big-design-up-front prototypes",
        "- Orthogonality reduces blast radius of every change",
      ].join("\n"),
      isInbox: true,
      isPinned: false,
    },
  });

  // 6. Sample Tasks — Work
  const today = startOfTodayUtc(0);
  const tomorrow = startOfTodayUtc(1);

  await prisma.task.upsert({
    where: { id: "task_work_load_test" },
    update: {
      title: "Run staging load test & verify migration checklist",
      dueDate: today,
      timeBlock: "09:00 - 10:30",
    },
    create: {
      id: "task_work_load_test",
      workspaceId: workWorkspace.id,
      projectId: workLaunchProject.id,
      noteId: workLaunchNote.id,
      title: "Run staging load test & verify migration checklist",
      dueDate: today,
      timeBlock: "09:00 - 10:30",
      isDone: false,
    },
  });

  await prisma.task.upsert({
    where: { id: "task_work_rfc_review" },
    update: {
      title: "Review rate-limiting middleware RFC",
      dueDate: today,
      timeBlock: "13:30 - 15:00",
    },
    create: {
      id: "task_work_rfc_review",
      workspaceId: workWorkspace.id,
      projectId: workPlatformProject.id,
      noteId: null,
      title: "Review rate-limiting middleware RFC",
      dueDate: today,
      timeBlock: "13:30 - 15:00",
      isDone: false,
    },
  });

  await prisma.task.upsert({
    where: { id: "task_work_standup_prep" },
    update: {
      title: "Finalize onboarding copy with design",
      dueDate: today,
      timeBlock: "11:00 - 11:30",
    },
    create: {
      id: "task_work_standup_prep",
      workspaceId: workWorkspace.id,
      projectId: workLaunchProject.id,
      noteId: workLaunchNote.id,
      title: "Finalize onboarding copy with design",
      dueDate: today,
      timeBlock: "11:00 - 11:30",
      isDone: true,
    },
  });

  // 7. Sample Tasks — Personal
  await prisma.task.upsert({
    where: { id: "task_personal_run" },
    update: {
      title: "Morning 6 km Zone 2 run",
      dueDate: today,
      timeBlock: "06:30 - 07:30",
    },
    create: {
      id: "task_personal_run",
      workspaceId: personalWorkspace.id,
      projectId: personalHealthProject.id,
      noteId: personalTrainingNote.id,
      title: "Morning 6 km Zone 2 run",
      dueDate: today,
      timeBlock: "06:30 - 07:30",
      isDone: true,
    },
  });

  await prisma.task.upsert({
    where: { id: "task_personal_read" },
    update: {
      title: "Read 30 pages before bed (no screens)",
      dueDate: today,
      timeBlock: "21:00 - 21:45",
      recurrence: RecurrenceRule.daily,
    },
    create: {
      id: "task_personal_read",
      workspaceId: personalWorkspace.id,
      projectId: personalReadingProject.id,
      noteId: null,
      title: "Read 30 pages before bed (no screens)",
      dueDate: today,
      timeBlock: "21:00 - 21:45",
      recurrence: RecurrenceRule.daily,
      isDone: false,
    },
  });

  await prisma.task.upsert({
    where: { id: "task_personal_groceries" },
    update: {
      title: "Restock electrolytes & whole-bean coffee",
      dueDate: tomorrow,
      timeBlock: null,
    },
    create: {
      id: "task_personal_groceries",
      workspaceId: personalWorkspace.id,
      projectId: personalHealthProject.id,
      noteId: null,
      title: "Restock electrolytes & whole-bean coffee",
      dueDate: tomorrow,
      timeBlock: null,
      isDone: false,
    },
  });

  console.log("Kanso seed complete: Work & Personal workspaces initialized.");
}

main()
  .catch((error) => {
    console.error("Failed to seed Kanso database:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
