import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { ApiService } from '../../services/api.service';

@Component({
  selector: 'app-post-job',
  templateUrl: './post-job.component.html'
})
export class PostJobComponent implements OnInit {
  jobForm: FormGroup;

  readonly timeWindowOptions = [
    { value: 'ANYTIME', label: 'Anytime' },
    { value: 'MORNING', label: 'Morning' },
    { value: 'AFTERNOON', label: 'Afternoon' },
    { value: 'EVENING', label: 'Evening' }
  ];

  isSubmitting = false;
  errorMsg = '';

  constructor(
    private fb: FormBuilder,
    private api: ApiService,
    private router: Router
  ) {
    this.jobForm = this.fb.group({
      title: ['', Validators.required],
      description: ['', Validators.required],
      budget: [null, [Validators.required, Validators.min(1)]],
      location: [''],
      preferredDate: [''],
      preferredTimeWindow: ['ANYTIME', Validators.required]
    });
  }

  ngOnInit(): void {
    this.api.getMyCustomerProfile().subscribe({
      next: (profile) => {
        if (profile && (profile.city || profile.parish)) {
          const parts = [];
          if (profile.city) parts.push(profile.city);
          if (profile.parish) parts.push(profile.parish);
          this.jobForm.patchValue({ location: parts.join(', ') });
        }
      },
      error: () => {}
    });
  }

  submit(): void {
    this.errorMsg = '';

    if (this.jobForm.invalid) {
      this.jobForm.markAllAsTouched();
      this.errorMsg = 'Please fill out all required fields correctly.';
      return;
    }

    this.isSubmitting = true;
    const formValue = this.jobForm.value;

    this.api.addJob({
      title: formValue.title.trim(),
      description: formValue.description.trim(),
      budget: formValue.budget,
      location: formValue.location?.trim() || undefined,
      preferred_date: formValue.preferredDate || undefined,
      preferred_time_window: formValue.preferredTimeWindow
    }).subscribe({
      next: () => {
        this.isSubmitting = false;
        this.router.navigate(['/my-jobs']);
      },
      error: () => {
        this.isSubmitting = false;
        this.errorMsg = 'Failed to post job. Please try again.';
      }
    });
  }
}
