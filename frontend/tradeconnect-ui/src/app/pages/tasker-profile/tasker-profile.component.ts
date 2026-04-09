import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-tasker-profile',
  templateUrl: './tasker-profile.component.html',
  styleUrls: ['./tasker-profile.component.css']
})
export class TaskerProfileComponent implements OnInit {
  tasker: any = null;
  reviews: any[] = [];
  loading = true;
  error = '';
  currentUserId: number | null = null;
  isCreatingConversation = false;
  loadingReviews = true;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private api: ApiService,
    private auth: AuthService
  ) {}

  ngOnInit(): void {
    this.currentUserId = this.auth.getUserId();

    const id = Number(this.route.snapshot.paramMap.get('id'));
    this.api.getTaskerById(id).subscribe({
      next: (data) => {
        this.tasker = data;
        this.loading = false;
        this.loadReviews(id);
      },
      error: () => {
        this.error = 'Tasker not found.';
        this.loading = false;
        this.loadingReviews = false;
      }
    });
  }

  private loadReviews(taskerId: number): void {
    this.loadingReviews = true;
    this.api.getTaskerReviews(taskerId).subscribe({
      next: (data) => {
        this.reviews = Array.isArray(data) ? data : [];
        this.loadingReviews = false;
      },
      error: () => {
        this.reviews = [];
        this.loadingReviews = false;
      }
    });
  }

  contactTasker(): void {
    if (!this.currentUserId || !this.tasker?.id || this.isCreatingConversation) return;

    if (this.currentUserId === Number(this.tasker.id)) {
      alert("You can't message yourself");
      return;
    }

    this.isCreatingConversation = true;

    this.api.createConversation({ seller_id: this.tasker.id }).subscribe({
      next: (convo) => {
        this.isCreatingConversation = false;
        this.router.navigate(['/conversation', convo.id]);
      },
      error: () => {
        this.isCreatingConversation = false;
      }
    });
  }

  getReviewSummary(): string {
    const reviewCount = Number(this.tasker?.review_count || 0);
    if (reviewCount <= 0) return 'No verified reviews yet';
    if (reviewCount === 1) return '1 verified review';
    return `${reviewCount} verified reviews`;
  }

  getAvailabilityLabel(value: string): string {
    const labels: Record<string, string> = {
      WEEKDAYS: 'Weekdays',
      WEEKENDS: 'Weekends',
      EVENINGS: 'Evenings',
      FLEXIBLE: 'Flexible'
    };

    return labels[(value || '').toUpperCase()] || 'Flexible';
  }

  getAvailabilityWindowsLabel(windows: string[] | null | undefined): string {
    const labels: Record<string, string> = {
      MORNING: 'Morning',
      AFTERNOON: 'Afternoon',
      EVENING: 'Evening',
      SATURDAY: 'Saturday',
      SUNDAY: 'Sunday'
    };

    const values = Array.isArray(windows) ? windows : [];
    if (!values.length) return 'Flexible timing';

    return values.map((value) => labels[(value || '').toUpperCase()] || value).join(', ');
  }

  getImageUrl(path: string): string {
    if (!path) return '';
    if (path.startsWith('http') || path.startsWith('/assets/')) return path;
    return environment.apiUrl.replace('/api', '') + path;
  }
}
