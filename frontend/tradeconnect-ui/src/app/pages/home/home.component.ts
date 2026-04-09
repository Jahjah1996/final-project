import { Component, OnInit } from '@angular/core';
import { ApiService } from 'src/app/services/api.service';
import { AuthService } from 'src/app/services/auth.service';
import { Router } from '@angular/router';

type HomeCategory = {
  name: string;
  slug: string;
  blurb?: string;
  startingPrice?: string;
};

type LandingStep = {
  number: string;
  title: string;
  description: string;
};

type LandingStat = {
  value: string;
  label: string;
};

type LandingTestimonial = {
  quote: string;
  name: string;
  service: string;
};

@Component({
  selector: 'app-home',
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.css']
})
export class HomeComponent implements OnInit {
  jobs: any[] = [];
  assignedJobs: any[] = [];
  loading = false;
  error = '';
  role: 'CUSTOMER' | 'TASKER' | 'ADMIN' | '' = '';
  taskerTab: 'OPEN' | 'ASSIGNED' = 'OPEN';

  private fallbackCategories: HomeCategory[] = [
    { name: 'Furniture Assembly', slug: 'furniture-assembly', blurb: 'Desks, beds, shelving, and same-day setup.', startingPrice: 'From $49' },
    { name: 'Mounting and Installation', slug: 'mounting-and-installation', blurb: 'TVs, shelves, art, mirrors, and more.', startingPrice: 'From $65' },
    { name: 'Cleaning', slug: 'cleaning', blurb: 'One-time resets and recurring home cleaning.', startingPrice: 'From $52' },
    { name: 'Home Repairs', slug: 'home-repairs', blurb: 'Patch, fix, tighten, seal, and troubleshoot.', startingPrice: 'From $71' },
    { name: 'Moving Help', slug: 'moving-help', blurb: 'Heavy lifting, packing, and apartment moves.', startingPrice: 'From $67' },
    { name: 'Delivery', slug: 'delivery', blurb: 'Store pickups, errands, and local drop-offs.', startingPrice: 'From $38' }
  ];

  categories: HomeCategory[] = [...this.fallbackCategories];

  landingStats: LandingStat[] = [
    { value: '3.4M+', label: 'furniture assemblies completed' },
    { value: '1.5M+', label: 'moving tasks booked' },
    { value: '1M+', label: 'mounting projects finished' },
    { value: 'Daily', label: 'support and in-app coordination' }
  ];

  landingSteps: LandingStep[] = [
    {
      number: '01',
      title: 'Choose the help you need',
      description: 'Browse trusted Jamaican helpers by category, price, availability, and customer feedback.'
    },
    {
      number: '02',
      title: 'Book on your schedule',
      description: 'Post a job, compare applicants, and hire the right person without leaving the platform.'
    },
    {
      number: '03',
      title: 'Chat, manage, and review',
      description: 'Keep everything in one place with messaging, notifications, job tracking, and reviews.'
    }
  ];

  landingTestimonials: LandingTestimonial[] = [
    {
      quote: 'TradeConnect made it easy to post the job, compare applicants, and hire someone the same day.',
      name: 'Elena P.',
      service: 'Furniture assembly'
    },
    {
      quote: 'The messaging and notifications kept everything organized from first quote to final walkthrough.',
      name: 'Marcus T.',
      service: 'Home repairs'
    },
    {
      quote: 'I found a reliable tasker for moving help in under an hour and the experience felt polished end to end.',
      name: 'Janelle R.',
      service: 'Moving help'
    }
  ];

  constructor(private api: ApiService, public auth: AuthService, private router: Router) {}

  ngOnInit(): void {
    this.role = this.auth.getRole();

    if (!this.auth.isLoggedIn()) {
      this.categories = [...this.fallbackCategories];
      return;
    }

    if (this.role === 'TASKER') {
      this.loadOpenJobs();
      this.loadAssignedJobs();
      return;
    }

    // If the user is a CUSTOMER, their home page is now removed. They are redirected to my jobs.
    if (this.role === 'CUSTOMER') {
      this.router.navigate(['/my-jobs']);
      return;
    }
  }

  private loadOpenJobs(): void {
    this.loading = true;
    this.api.getJobs().subscribe({
      next: (data) => {
        this.jobs = data;
        this.loading = false;
      },
      error: () => {
        this.error = 'Failed to load jobs.';
        this.loading = false;
      }
    });
  }

  private loadAssignedJobs(): void {
    this.api.getMyAssignedJobs('ALL').subscribe({
      next: (data) => {
        this.assignedJobs = Array.isArray(data) ? data : [];
      },
      error: () => {
        this.assignedJobs = [];
      }
    });
  }

  setTaskerTab(tab: 'OPEN' | 'ASSIGNED'): void {
    this.taskerTab = tab;
  }

  private loadTaskerCategories(): void {
    this.api.getTaskerCategories().subscribe({
      next: (data) => {
        if (!Array.isArray(data) || !data.length) {
          this.categories = [...this.fallbackCategories];
          return;
        }

        this.categories = data.map((row: any, index: number) => ({
          name: row.name,
          slug: row.slug || (row.name || '').toLowerCase().replace(/\s+/g, '-'),
          blurb: this.fallbackCategories[index % this.fallbackCategories.length]?.blurb,
          startingPrice: this.fallbackCategories[index % this.fallbackCategories.length]?.startingPrice
        }));
      },
      error: () => {
        this.categories = [...this.fallbackCategories];
      }
    });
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

  getScheduleFitClasses(score: number | null | undefined): string {
    const value = Number(score || 0);
    if (value >= 40) return 'bg-emerald-100 text-emerald-700';
    if (value >= 20) return 'bg-amber-100 text-amber-700';
    return 'bg-slate-100 text-slate-700';
  }
}
