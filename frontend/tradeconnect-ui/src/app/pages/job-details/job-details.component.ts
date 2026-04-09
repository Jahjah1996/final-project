import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-job-details',
  templateUrl: './job-details.component.html'
})
export class JobDetailsComponent implements OnInit {
  job: any = null;
  loading = true;
  errorMsg = '';
  currentUserId: number | null = null;
  role: 'CUSTOMER' | 'TASKER' | 'ADMIN' | '' = '';

  myApplication: any = null;
  applications: any[] = [];
  applyMessage = '';

  applying = false;
  loadingApplications = false;
  hiringTaskerId: number | null = null;
  withdrawing = false;
  accepting = false;
  completing = false;
  loadingReview = false;
  reviewSubmitting = false;
  reviewError = '';
  existingReview: any = null;
  reviewRating = 5;
  reviewHover = 0;
  reviewComment = '';

  // Report form
  showReportForm = false;
  reportReason = '';
  reportDetails = '';
  submittingReport = false;
  reportSubmitted = false;
  reportError = '';

  paymentStatus: string | null = null;
  loadingPayment = false;
  paying = false;
  paymentSuccess = false;
  releasing = false;

  // Card form
  cardNumber = '';
  cardName = '';
  cardExpiry = '';
  cardCvv = '';
  saveCard = false;
  hasSavedCard = false;
  useSavedCard = false;
  savedCardLast4 = '';
  savedCardExpiry = '';
  savedCardName = '';

  editingBudget = false;
  newBudget: number | null = null;
  savingBudget = false;

  constructor(
    private route: ActivatedRoute,
    private api: ApiService,
    private router: Router,
    private auth: AuthService
  ) {}

  ngOnInit(): void {
    this.currentUserId = this.auth.getUserId();
    this.role = this.auth.getRole();
    this.loadSavedCard();

    const id = Number(this.route.snapshot.paramMap.get('id'));
    this.api.getJobById(id).subscribe({
      next: (data) => {
        this.job = data;
        this.loading = false;

        if (this.role === 'TASKER') {
          this.loadMyApplication();
        }

        if (this.role === 'CUSTOMER' && this.currentUserId && Number(this.job?.owner_id) === Number(this.currentUserId)) {
          this.loadApplications();
          if (this.job.status === 'COMPLETED') {
            this.loadExistingReview();
            this.loadPaymentStatus();
          }
          // Load payment status for IN_PROGRESS jobs too (escrow may already be funded)
          if (this.job.status === 'IN_PROGRESS') {
            this.loadPaymentStatus();
          }
        }
      },
      error: () => {
        this.errorMsg = 'Job not found.';
        this.loading = false;
      }
    });
  }

  private loadExistingReview(): void {
    if (!this.job?.id) return;

    this.loadingReview = true;
    this.reviewError = '';
    this.api.getJobReview(Number(this.job.id)).subscribe({
      next: (review) => {
        this.existingReview = review;
        this.loadingReview = false;
      },
      error: () => {
        this.loadingReview = false;
      }
    });
  }

  private loadPaymentStatus(): void {
    if (!this.job?.id) return;
    this.loadingPayment = true;
    this.api.getPaymentStatus(Number(this.job.id)).subscribe({
      next: (res) => {
        this.paymentStatus = res.status;
        this.loadingPayment = false;
        if (this.paymentStatus === 'SUCCEEDED' || this.paymentStatus === 'IN_ESCROW' || this.paymentStatus === 'RELEASED') {
          this.paymentSuccess = true;
        }
      },
      error: () => {
        this.loadingPayment = false;
      }
    });
  }

  private loadMyApplication(): void {
    if (!this.job?.id) return;
    this.api.getMyJobApplication(Number(this.job.id)).subscribe({
      next: (data) => (this.myApplication = data),
      error: () => (this.myApplication = null)
    });
  }

  private loadApplications(): void {
    if (!this.job?.id) return;
    this.loadingApplications = true;
    this.api.getJobApplications(Number(this.job.id)).subscribe({
      next: (data) => {
        this.applications = Array.isArray(data) ? data : [];
        this.loadingApplications = false;
      },
      error: () => {
        this.applications = [];
        this.loadingApplications = false;
      }
    });
  }

  applyToJob(): void {
    if (!this.job?.id || this.applying) return;

    this.applying = true;
    this.api.applyToJob(Number(this.job.id), { message: this.applyMessage.trim() || undefined }).subscribe({
      next: (app) => {
        this.myApplication = app;
        this.applying = false;
      },
      error: () => {
        this.applying = false;
        alert('Failed to apply. Please try again.');
      }
    });
  }

  withdrawApplication(): void {
    if (!this.job?.id || this.withdrawing) return;
    if (!this.myApplication) return;

    this.withdrawing = true;
    this.api.withdrawJobApplication(Number(this.job.id)).subscribe({
      next: (app) => {
        this.myApplication = app;
        this.withdrawing = false;
      },
      error: (err) => {
        this.withdrawing = false;
        alert(err?.error?.error || 'Failed to withdraw application.');
      }
    });
  }

  acceptAssignedJob(): void {
    if (!this.job?.id || this.accepting) return;

    this.accepting = true;
    this.api.acceptJob(Number(this.job.id)).subscribe({
      next: (job) => {
        this.job = job;
        this.accepting = false;
      },
      error: (err) => {
        this.accepting = false;
        alert(err?.error?.error || 'Failed to accept job.');
      }
    });
  }

  completeJob(): void {
    if (!this.job?.id || this.completing) return;

    this.completing = true;
    this.api.updateJobStatus(Number(this.job.id), 'COMPLETED').subscribe({
      next: (job) => {
        this.job = job;
        this.completing = false;
        if (this.role === 'CUSTOMER') {
          this.loadExistingReview();
          this.loadPaymentStatus();
        }
      },
      error: (err) => {
        this.completing = false;
        alert(err?.error?.error || 'Failed to update job status.');
      }
    });
  }

  submitReview(): void {
    if (!this.job?.id || this.reviewSubmitting || this.existingReview) return;

    this.reviewError = '';
    this.reviewSubmitting = true;

    this.api.submitJobReview(Number(this.job.id), {
      rating: Number(this.reviewRating),
      comment: this.reviewComment.trim() || undefined
    }).subscribe({
      next: (review) => {
        this.existingReview = review;
        this.reviewSubmitting = false;
      },
      error: (err) => {
        this.reviewSubmitting = false;
        this.reviewError = err?.error?.error || 'Failed to submit review.';
      }
    });
  }

  submitReport(): void {
    if (!this.job?.id || this.submittingReport || !this.reportReason) return;
    if (!this.job.assigned_tasker_id) { this.reportError = 'No tasker assigned to report.'; return; }

    this.reportError = '';
    this.submittingReport = true;
    this.api.submitReport({
      job_id: Number(this.job.id),
      reported_user_id: Number(this.job.assigned_tasker_id),
      reason: this.reportReason,
      details: this.reportDetails.trim() || undefined
    }).subscribe({
      next: () => {
        this.submittingReport = false;
        this.reportSubmitted = true;
        this.showReportForm = false;
      },
      error: (err) => {
        this.submittingReport = false;
        this.reportError = err?.error?.error || 'Failed to submit report.';
      }
    });
  }

  processPayment(): void {
    if (!this.job?.id || this.paying) return;

    // If using saved card, skip form validation
    const cardNum = this.useSavedCard ? this.savedCardLast4 : this.cardNumber.replace(/\s/g, '');
    if (!this.useSavedCard) {
      if (cardNum.length < 13) { alert('Please enter a valid card number.'); return; }
      if (!this.cardName.trim()) { alert('Please enter the cardholder name.'); return; }
      if (!this.cardExpiry.trim()) { alert('Please enter the card expiry date.'); return; }
      if (!this.cardCvv.trim() || this.cardCvv.length < 3) { alert('Please enter the CVV.'); return; }
    }

    if (this.saveCard && !this.useSavedCard) {
      const key = `tc_saved_card_${this.currentUserId}`;
      localStorage.setItem(key, JSON.stringify({
        last4: cardNum.slice(-4),
        expiry: this.cardExpiry,
        name: this.cardName
      }));
      this.loadSavedCard();
    }

    this.paying = true;
    this.api.createPaymentIntent(Number(this.job.id)).subscribe({
      next: (intent) => {
        this.api.confirmPayment(intent.paymentIntentId).subscribe({
          next: () => {
            this.paying = false;
            this.paymentStatus = 'IN_ESCROW';
            this.paymentSuccess = true;
          },
          error: (err) => {
            this.paying = false;
            alert('Payment failed: ' + (err?.error?.error || 'Unknown error'));
          }
        });
      },
      error: (err) => {
        this.paying = false;
        alert('Failed to initialize payment: ' + (err?.error?.error || 'Unknown error'));
      }
    });
  }

  private loadSavedCard(): void {
    const key = `tc_saved_card_${this.currentUserId}`;
    const raw = localStorage.getItem(key);
    if (raw) {
      try {
        const card = JSON.parse(raw);
        this.hasSavedCard = true;
        this.useSavedCard = true;
        this.savedCardLast4 = card.last4 || '';
        this.savedCardExpiry = card.expiry || '';
        this.savedCardName = card.name || '';
      } catch { this.hasSavedCard = false; }
    }
  }

  formatCardNumber(event: any): void {
    let val = event.target.value.replace(/\D/g, '').slice(0, 16);
    this.cardNumber = val.replace(/(\d{4})(?=\d)/g, '$1 ');
  }

  formatExpiry(event: any): void {
    let val = event.target.value.replace(/\D/g, '').slice(0, 4);
    if (val.length >= 3) val = val.slice(0, 2) + '/' + val.slice(2);
    this.cardExpiry = val;
  }

  releasePayment(): void {
    if (!this.job?.id || this.releasing) return;
    this.releasing = true;
    this.api.releasePayment(Number(this.job.id)).subscribe({
      next: () => {
        this.releasing = false;
        this.paymentStatus = 'RELEASED';
        this.paymentSuccess = true;
      },
      error: (err) => {
        this.releasing = false;
        alert('Failed to release payment: ' + (err?.error?.error || 'Unknown error'));
      }
    });
  }

  startEditBudget(): void {
    this.newBudget = Number(this.job?.budget || 0);
    this.editingBudget = true;
  }

  cancelEditBudget(): void {
    this.editingBudget = false;
    this.newBudget = null;
  }

  saveBudget(): void {
    if (!this.job?.id || this.savingBudget || this.newBudget === null || this.newBudget < 0) return;
    this.savingBudget = true;
    this.api.updateJobBudget(Number(this.job.id), this.newBudget).subscribe({
      next: (job) => {
        this.job = job;
        this.editingBudget = false;
        this.savingBudget = false;
        this.newBudget = null;
      },
      error: (err) => {
        this.savingBudget = false;
        alert(err?.error?.error || 'Failed to update budget.');
      }
    });
  }

  hire(taskerId: number): void {
    if (!this.job?.id || this.hiringTaskerId) return;

    this.hiringTaskerId = taskerId;
    this.api.hireTasker(Number(this.job.id), taskerId).subscribe({
      next: (resp) => {
        this.hiringTaskerId = null;
        if (resp?.job) this.job = resp.job;
        this.loadApplications();
        if (resp?.conversation?.id) {
          this.router.navigate(['/conversation', resp.conversation.id]);
        }
      },
      error: (err) => {
        this.hiringTaskerId = null;
        alert(err?.error?.error || 'Failed to hire tasker.');
      }
    });
  }

  contactOwner(): void {
    if (!this.currentUserId || !this.job?.owner_id) return;

    if (this.currentUserId === Number(this.job.owner_id)) {
      alert("You can't message yourself");
      return;
    }

    this.api
      .createConversation({
        job_id: this.job.id,
        seller_id: this.job.owner_id
      })
      .subscribe((convo) => {
        this.router.navigate(['/conversation', convo.id]);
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
