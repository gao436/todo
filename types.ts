
export type RecurrenceType = 'none' | 'daily' | 'weekly' | 'monthly';

export interface Todo {
  id: string;
  title: string;
  description?: string;
  category: string; // New: Category for grouping
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
  reminderEnabled: boolean;
  reminderOffsetMinutes?: number;
  recurrence: {
    type: RecurrenceType;
    daysOfWeek?: number[]; 
  };
  completedDates: string[]; 
  reminderTriggeredDates: string[]; // Track when the alarm actually fired
  createdAt: number;
}

export interface CalendarDay {
  date: Date;
  isCurrentMonth: boolean;
  isToday: boolean;
  tasks: Todo[];
}
