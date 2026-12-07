export interface LinkedTaskItem {
  id: string;
  title: string;
  isDone: boolean;
  timeBlock: string | null;
  dueDate: string | null;
}

export interface NoteRecord {
  id: string;
  workspaceId: string;
  projectId: string | null;
  project: {
    id: string;
    name: string;
    color: string;
  } | null;
  title: string;
  contentMd: string;
  isInbox: boolean;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
  tasks: LinkedTaskItem[];
}

export interface WorkspaceTaskOption {
  id: string;
  title: string;
  isDone: boolean;
  timeBlock: string | null;
  noteId: string | null;
}
