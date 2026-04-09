import { Component, OnInit } from '@angular/core';
import { ApiService } from '../../services/api.service';
import { AuthService } from '../../services/auth.service';
import { environment } from '../../../environments/environment';

type Category = {
  id: number;
  name: string;
  slug: string;
};

@Component({
  selector: 'app-profile',
  templateUrl: './profile.component.html',
  styleUrls: ['./profile.component.css']
})
export class ProfileComponent implements OnInit {
  user: any = {};
  role: 'CUSTOMER' | 'TASKER' | 'ADMIN' | '' = '';

  loading = true;
  saving = false;
  error = '';
  success = '';
  showToast = false;
  toastMessage = 'Profile changes saved successfully!';
  
  balance = 0;
  withdrawing = false;
  showWithdrawForm = false;

  // Bank details form
  bankName = '';
  bankAccountName = '';
  bankAccountNumber = '';
  bankBranch = '';
  saveBankDetails = false;
  hasSavedBank = false;
  useSavedBank = false;
  savedBankDisplayName = '';
  savedBankAccountLast4 = '';

  bio = '';
  hourlyRate: number | null = 0;
  avatarUrl = '';
  uploadingAvatar = false;
  city = '';
  parish = '';
  serviceRadiusKm: number | null = 10;
  availability = 'FLEXIBLE';
  availabilityWindows: string[] = [];

  categories: Category[] = [];
  selectedCategoryIds: number[] = [];
  readonly availabilityOptions = [
    { value: 'FLEXIBLE', label: 'Flexible' },
    { value: 'WEEKDAYS', label: 'Weekdays' },
    { value: 'WEEKENDS', label: 'Weekends' },
    { value: 'EVENINGS', label: 'Evenings' }
  ];
  readonly availabilityWindowOptions = [
    { value: 'MORNING', label: 'Morning' },
    { value: 'AFTERNOON', label: 'Afternoon' },
    { value: 'EVENING', label: 'Evening' },
    { value: 'SATURDAY', label: 'Saturday' },
    { value: 'SUNDAY', label: 'Sunday' }
  ];

  constructor(private api: ApiService, public auth: AuthService) {}

  ngOnInit(): void {
    this.user = this.auth.getUser();
    this.role = this.auth.getRole();
    this.loadSavedBankDetails();

    if (this.role === 'CUSTOMER') {
      this.loadCustomerProfileEditor();
      return;
    }

    if (this.role !== 'TASKER') {
      this.loading = false;
      return;
    }

    this.loadTaskerProfileEditor();
  }

  private loadTaskerProfileEditor(): void {
    this.loading = true;
    this.error = '';

    this.api.getTaskerCategories().subscribe({
      next: (categoryRows) => {
        this.categories = (categoryRows || []).map((row: any) => ({
          id: Number(row.id),
          name: row.name,
          slug: row.slug
        }));

        this.api.getMyTaskerProfile().subscribe({
          next: (profile) => {
            this.bio = profile?.bio || '';
            this.balance = Number(profile?.balance || 0);
            this.hourlyRate = Number(profile?.hourly_rate || 0);
            this.avatarUrl = profile?.avatar_url || '';
            this.city = profile?.city || '';
            this.parish = profile?.parish || '';
            this.serviceRadiusKm = Number(profile?.service_radius_km || 10);
            this.availability = profile?.availability || 'FLEXIBLE';
            this.availabilityWindows = Array.isArray(profile?.availability_windows) ? profile.availability_windows : [];
            this.selectedCategoryIds = (profile?.categories || [])
              .map((c: any) => Number(c.id))
              .filter((id: number) => Number.isInteger(id) && id > 0);
            this.loading = false;
          },
          error: (err) => {
            this.error = err.error?.error || 'Failed to load tasker profile.';
            this.loading = false;
          }
        });
      },
      error: () => {
        this.categories = [];
        this.error = 'Failed to load categories.';
        this.loading = false;
      }
    });
  }

  toggleCategory(categoryId: number, checked: boolean): void {
    if (checked) {
      if (!this.selectedCategoryIds.includes(categoryId)) {
        this.selectedCategoryIds = [...this.selectedCategoryIds, categoryId];
      }
      return;
    }

    this.selectedCategoryIds = this.selectedCategoryIds.filter((id) => id !== categoryId);
  }

  toggleAvailabilityWindow(window: string, checked: boolean): void {
    if (checked) {
      if (!this.availabilityWindows.includes(window)) {
        this.availabilityWindows = [...this.availabilityWindows, window];
      }
      return;
    }

    this.availabilityWindows = this.availabilityWindows.filter((value) => value !== window);
  }

  saveTaskerProfile(): void {
    if (this.role !== 'TASKER' || this.saving) return;

    this.success = '';
    this.error = '';

    const rate = Number(this.hourlyRate);
    if (!Number.isFinite(rate) || rate < 0) {
      this.error = 'Hourly rate must be a non-negative number.';
      return;
    }

    const radius = Number(this.serviceRadiusKm);
    if (!Number.isFinite(radius) || radius < 0 || radius > 200) {
      this.error = 'Service radius must be between 0 and 200 km.';
      return;
    }

    this.saving = true;

    this.api
      .updateMyTaskerProfile({
        bio: this.bio.trim(),
        hourly_rate: rate,
        avatar_url: this.avatarUrl.trim(),
        city: this.city.trim(),
        parish: this.parish.trim(),
        service_radius_km: radius,
        availability: this.availability,
        availability_windows: this.availabilityWindows,
        category_ids: this.selectedCategoryIds
      })
      .subscribe({
        next: (profile) => {
          this.saving = false;
          this.toastMessage = 'Profile changes saved successfully!';
          this.showToast = true;
          setTimeout(() => this.showToast = false, 3000);

          this.bio = profile?.bio || '';
          this.balance = Number(profile?.balance || this.balance);
          this.hourlyRate = Number(profile?.hourly_rate || rate);
          this.avatarUrl = profile?.avatar_url || '';
          this.city = profile?.city || '';
          this.parish = profile?.parish || '';
          this.serviceRadiusKm = Number(profile?.service_radius_km || radius);
          this.availability = profile?.availability || 'FLEXIBLE';
          this.availabilityWindows = Array.isArray(profile?.availability_windows) ? profile.availability_windows : [];
          this.selectedCategoryIds = (profile?.categories || [])
            .map((c: any) => Number(c.id))
            .filter((id: number) => Number.isInteger(id) && id > 0);
        },
        error: (err) => {
          this.saving = false;
          this.error = err.error?.error || 'Failed to update profile.';
        }
      });
  }

  private loadCustomerProfileEditor(): void {
    this.loading = true;
    this.error = '';

    this.api.getMyCustomerProfile().subscribe({
      next: (profile) => {
        this.avatarUrl = profile?.avatar_url || '';
        this.city = profile?.city || '';
        this.parish = profile?.parish || '';
        this.loading = false;
      },
      error: (err) => {
        this.error = err.error?.error || 'Failed to load customer profile.';
        this.loading = false;
      }
    });
  }

  saveCustomerProfile(): void {
    if (this.role !== 'CUSTOMER' || this.saving) return;

    this.success = '';
    this.error = '';
    this.saving = true;

    this.api.updateMyCustomerProfile({
      avatar_url: this.avatarUrl.trim(),
      city: this.city.trim(),
      parish: this.parish.trim()
    }).subscribe({
      next: (profile) => {
        this.saving = false;
        this.toastMessage = 'Profile changes saved successfully!';
        this.showToast = true;
        setTimeout(() => this.showToast = false, 3000);

        this.avatarUrl = profile?.avatar_url || '';
        this.city = profile?.city || '';
        this.parish = profile?.parish || '';
      },
      error: (err) => {
        this.saving = false;
        this.error = err.error?.error || 'Failed to update customer profile.';
      }
    });
  }

  onAvatarSelected(event: any): void {
    const file = event.target.files[0];
    if (file) {
      this.uploadingAvatar = true;
      this.api.uploadFile(file).subscribe({
        next: (res) => {
          this.avatarUrl = res.url;
          this.uploadingAvatar = false;
        },
        error: () => {
          this.error = 'Failed to upload avatar.';
          this.uploadingAvatar = false;
        }
      });
    }
  }

  getImageUrl(path: string): string {
    if (!path) return '';
    if (path.startsWith('http') || path.startsWith('/assets/')) return path;
    return environment.apiUrl.replace('/api', '') + path;
  }

  withdrawBalance(): void {
    if (this.withdrawing) return;

    // Validate bank form if not using saved details
    if (!this.useSavedBank) {
      if (!this.bankName.trim()) { alert('Please enter your bank name.'); return; }
      if (!this.bankAccountName.trim()) { alert('Please enter the account holder name.'); return; }
      if (!this.bankAccountNumber.trim() || this.bankAccountNumber.length < 6) { alert('Please enter a valid account number.'); return; }
      if (!this.bankBranch.trim()) { alert('Please enter your branch or sort code.'); return; }
    }

    if (this.saveBankDetails && !this.useSavedBank) {
      const userId = this.auth.getUserId();
      const key = `tc_saved_bank_${userId}`;
      localStorage.setItem(key, JSON.stringify({
        bankName: this.bankName,
        accountName: this.bankAccountName,
        accountLast4: this.bankAccountNumber.slice(-4),
        branch: this.bankBranch
      }));
      this.loadSavedBankDetails();
    }

    this.withdrawing = true;
    this.api.withdrawBalance().subscribe({
      next: (res) => {
        this.withdrawing = false;
        this.balance = 0;
        this.showWithdrawForm = false;
        this.toastMessage = `$${res.withdrawnAmount?.toFixed(2) || '0.00'} successfully transferred to your bank account!`;
        this.showToast = true;
        setTimeout(() => this.showToast = false, 4000);
      },
      error: (err) => {
        this.withdrawing = false;
        this.error = err?.error?.error || 'Failed to process withdrawal.';
      }
    });
  }

  private loadSavedBankDetails(): void {
    const userId = this.auth.getUserId();
    const key = `tc_saved_bank_${userId}`;
    const raw = localStorage.getItem(key);
    if (raw) {
      try {
        const bank = JSON.parse(raw);
        this.hasSavedBank = true;
        this.useSavedBank = true;
        this.savedBankDisplayName = bank.bankName || '';
        this.savedBankAccountLast4 = bank.accountLast4 || '';
      } catch { this.hasSavedBank = false; }
    }
  }
}
