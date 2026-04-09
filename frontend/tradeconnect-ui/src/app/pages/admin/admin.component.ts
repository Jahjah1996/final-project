import { Component, OnInit } from '@angular/core';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-admin',
  templateUrl: './admin.component.html'
})
export class AdminComponent implements OnInit {
  // Section toggle: reports, reviews, or approvals
  activeSection: 'reports' | 'reviews' | 'approvals' = 'reports';

  // Reports state
  reports: any[] = [];
  loadingReports = true;
  reportsError = '';
  activeTab: 'ALL' | 'PENDING' | 'UNDER_REVIEW' | 'RESOLVED' | 'DISMISSED' = 'ALL';
  selectedReport: any = null;
  adminNotes = '';
  updating = false;
  suspending = false;
  updateSuccess = '';

  // Reviews state
  reviews: any[] = [];
  loadingReviews = false;
  reviewsError = '';
  reviewFilter: 'ALL' | '1' | '2' | '3' | '4' | '5' = 'ALL';

  // Approvals state
  approvals: any[] = [];
  loadingApprovals = false;
  approvalsError = '';

  constructor(private api: ApiService, private auth: AuthService, private router: Router) {}

  ngOnInit(): void {
    const role = this.auth.getRole();
    if ((role || '').toUpperCase() !== 'ADMIN') {
      this.router.navigate(['/']);
      return;
    }
    this.loadReports();
  }

  // ---- Section switching ----
  showSection(section: 'reports' | 'reviews' | 'approvals'): void {
    this.activeSection = section;
    if (section === 'reviews' && !this.reviews.length && !this.loadingReviews) {
      this.loadReviews();
    }
    if (section === 'approvals' && !this.approvals.length && !this.loadingApprovals) {
      this.loadApprovals();
    }
  }

  // ---- Reports ----
  loadReports(): void {
    this.loadingReports = true;
    this.api.getAdminReports().subscribe({
      next: (data) => {
        this.reports = Array.isArray(data) ? data : [];
        this.loadingReports = false;
      },
      error: (err) => {
        this.reportsError = err?.error?.error || 'Failed to load reports.';
        this.loadingReports = false;
      }
    });
  }

  get filteredReports(): any[] {
    if (this.activeTab === 'ALL') return this.reports;
    return this.reports.filter(r => r.status === this.activeTab);
  }

  setTab(tab: string): void {
    this.activeTab = tab as 'ALL' | 'PENDING' | 'UNDER_REVIEW' | 'RESOLVED' | 'DISMISSED';
  }

  selectReport(report: any): void {
    this.selectedReport = { ...report };
    this.adminNotes = report.admin_notes || '';
    this.updateSuccess = '';
  }

  closePanel(): void {
    this.selectedReport = null;
    this.adminNotes = '';
    this.updateSuccess = '';
  }

  updateStatus(status: string): void {
    if (!this.selectedReport || this.updating) return;
    this.updating = true;
    this.updateSuccess = '';
    this.api.updateReport(this.selectedReport.id, { status, admin_notes: this.adminNotes }).subscribe({
      next: (updated) => {
        this.updating = false;
        this.updateSuccess = `Status updated to ${status}`;
        const idx = this.reports.findIndex(r => r.id === updated.id);
        if (idx !== -1) this.reports[idx] = { ...this.reports[idx], status: updated.status, admin_notes: updated.admin_notes, resolved_at: updated.resolved_at };
        this.selectedReport = { ...this.reports[idx] };
      },
      error: (err) => {
        this.updating = false;
        alert(err?.error?.error || 'Failed to update report.');
      }
    });
  }

  suspendUser(): void {
    if (!this.selectedReport || this.suspending) return;
    if (!confirm(`Suspend ${this.selectedReport.reported_name}? They will be unable to access the platform.`)) return;
    this.suspending = true;
    this.api.suspendUser(this.selectedReport.id).subscribe({
      next: () => {
        this.suspending = false;
        this.updateSuccess = `${this.selectedReport.reported_name} has been suspended.`;
        this.loadReports();
        this.closePanel();
      },
      error: (err) => {
        this.suspending = false;
        alert(err?.error?.error || 'Failed to suspend user.');
      }
    });
  }

  getStatusColor(status: string): string {
    switch (status) {
      case 'PENDING': return 'bg-amber-100 text-amber-800';
      case 'UNDER_REVIEW': return 'bg-blue-100 text-blue-800';
      case 'RESOLVED': return 'bg-green-100 text-green-800';
      case 'DISMISSED': return 'bg-gray-100 text-gray-600';
      default: return 'bg-gray-100 text-gray-600';
    }
  }

  countByStatus(status: string): number {
    return this.reports.filter(r => r.status === status).length;
  }

  // ---- Reviews ----
  loadReviews(): void {
    this.loadingReviews = true;
    this.reviewsError = '';
    this.api.getAdminReviews().subscribe({
      next: (data) => {
        this.reviews = Array.isArray(data) ? data : [];
        this.loadingReviews = false;
      },
      error: (err) => {
        this.reviewsError = err?.error?.error || 'Failed to load reviews.';
        this.loadingReviews = false;
      }
    });
  }

  setReviewFilter(filter: string): void {
    this.reviewFilter = filter as 'ALL' | '1' | '2' | '3' | '4' | '5';
  }

  get filteredReviews(): any[] {
    if (this.reviewFilter === 'ALL') return this.reviews;
    return this.reviews.filter(r => String(r.rating) === this.reviewFilter);
  }

  get averageRating(): string {
    if (!this.reviews.length) return '—';
    const avg = this.reviews.reduce((sum, r) => sum + Number(r.rating), 0) / this.reviews.length;
    return avg.toFixed(2);
  }

  get fiveStarCount(): number {
    return this.reviews.filter(r => Number(r.rating) === 5).length;
  }

  getStarArray(rating: number): number[] {
    return [1, 2, 3, 4, 5];
  }

  isUrl(text: string): boolean {
    if(!text) return false;
    return text.startsWith('http') || text.startsWith('/');
  }

  getDocumentUrl(path: string): string {
    if (!path) return '';
    if (path.startsWith('http')) return path;
    return environment.apiUrl.replace('/api', '') + path;
  }

  // ---- Approvals ----
  loadApprovals() {
    this.loadingApprovals = true;
    this.approvalsError = '';
    this.api.getPendingTaskers().subscribe({
      next: (data) => {
        this.approvals = data || [];
        this.loadingApprovals = false;
      },
      error: () => {
        this.approvalsError = 'Failed to load tasker applications.';
        this.loadingApprovals = false;
      }
    });
  }

  approveTasker(id: number) {
    if (!confirm('Are you sure you want to approve this Tasker?')) return;
    this.api.approveTasker(id).subscribe({
      next: () => {
        this.approvals = this.approvals.filter(t => t.id !== id);
      },
      error: () => alert('Failed to approve tasker.')
    });
  }

  rejectTasker(id: number) {
    if (!confirm('Are you sure you want to reject this Tasker?')) return;
    this.api.rejectTasker(id).subscribe({
      next: () => {
        this.approvals = this.approvals.filter(t => t.id !== id);
      },
      error: () => alert('Failed to reject tasker.')
    });
  }
}
