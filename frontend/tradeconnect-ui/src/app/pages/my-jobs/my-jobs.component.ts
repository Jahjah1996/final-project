import { Component, OnInit } from '@angular/core';
import { ApiService } from '../../services/api.service';

type JobFilter = 'ALL' | 'OPEN' | 'IN_PROGRESS' | 'COMPLETED';

type MyJob = {
  id: number;
  title: string;
  description: string;
  budget: number;
  location?: string | null;
  preferred_date?: string | null;
  preferred_time_window?: string | null;
  status?: 'OPEN' | 'IN_PROGRESS' | 'COMPLETED' | string;
  hired_at?: string | null;
  accepted_at?: string | null;
  completed_at?: string | null;
  applications_count?: number;
  active_applications_count?: number;
  hired_applications_count?: number;
  assigned_tasker_name?: string | null;
  assigned_tasker_rating?: number;
  assigned_tasker_completed_tasks?: number;
};

@Component({
  selector: 'app-my-jobs',
  templateUrl: './my-jobs.component.html',
  styleUrls: ['./my-jobs.component.css']
})
export class MyJobsComponent implements OnInit {
  jobs: MyJob[] = [];
  loading = true;
  error = '';
  selectedFilter: JobFilter = 'ALL';

  constructor(private api: ApiService) {}

  ngOnInit(): void {
    this.loadJobs();
  }

  loadJobs(filter: JobFilter = this.selectedFilter): void {
    this.selectedFilter = filter;
    this.loading = true;
    this.error = '';

    this.api.getMyJobs(filter).subscribe({
      next: (data) => {
        this.jobs = Array.isArray(data) ? data : [];
        this.loading = false;
      },
      error: () => {
        this.error = 'Failed to load your jobs.';
        this.loading = false;
      }
    });
  }

  get totalJobs(): number {
    return this.jobs.length;
  }

  get openJobs(): number {
    return this.jobs.filter((job) => this.getStatus(job) === 'OPEN').length;
  }

  get inProgressJobs(): number {
    return this.jobs.filter((job) => this.getStatus(job) === 'IN_PROGRESS').length;
  }

  get completedJobs(): number {
    return this.jobs.filter((job) => this.getStatus(job) === 'COMPLETED').length;
  }

  get actionNeededJobs(): number {
    return this.jobs.filter((job) => {
      const status = this.getStatus(job);
      if (status === 'OPEN') return Number(job.active_applications_count || 0) > 0;
      if (status === 'IN_PROGRESS') return !!job.assigned_tasker_name && !job.accepted_at;
      return false;
    }).length;
  }

  getStatus(job: MyJob): string {
    return (job.status || 'OPEN').toString().toUpperCase();
  }

  getStatusClasses(job: MyJob): string {
    const status = this.getStatus(job);
    if (status === 'COMPLETED') return 'bg-emerald-100 text-emerald-700';
    if (status === 'IN_PROGRESS') return 'bg-blue-100 text-blue-700';
    return 'bg-amber-100 text-amber-700';
  }

  getLifecycleNote(job: MyJob): string {
    const status = this.getStatus(job);
    const applicationCount = Number(job.active_applications_count || 0);

    if (status === 'OPEN' && applicationCount > 0) {
      return `${applicationCount} active applicant${applicationCount === 1 ? '' : 's'} waiting for review`;
    }

    if (status === 'OPEN') {
      return 'Waiting for tasker applications';
    }

    if (status === 'IN_PROGRESS' && job.assigned_tasker_name && !job.accepted_at) {
      return `Waiting for ${job.assigned_tasker_name} to accept`;
    }

    if (status === 'IN_PROGRESS' && job.assigned_tasker_name && job.accepted_at) {
      return `${job.assigned_tasker_name} accepted and work is underway`;
    }

    if (status === 'COMPLETED' && job.completed_at) {
      return 'This job has been completed';
    }

    return 'View details for the latest status';
  }

  getPreferredTimeWindowLabel(value: string | null | undefined): string {
    const labels: Record<string, string> = {
      ANYTIME: 'Anytime',
      MORNING: 'Morning',
      AFTERNOON: 'Afternoon',
      EVENING: 'Evening'
    };

    return labels[(value || 'ANYTIME').toUpperCase()] || 'Anytime';
  }
}
