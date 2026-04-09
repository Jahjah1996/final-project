import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService } from '../../services/api.service';
import { environment } from '../../../environments/environment';

type TaskerCategory = {
  id?: number;
  name: string;
  slug: string;
  tasker_count?: number;
};

@Component({
  selector: 'app-taskers',
  templateUrl: './taskers.component.html',
  styleUrls: ['./taskers.component.css']
})
export class TaskersComponent implements OnInit {
  categories: TaskerCategory[] = [];
  taskers: any[] = [];

  selectedCategory = '';
  search = '';
  city = '';
  parish = '';
  availability = '';
  availabilityWindow = '';
  maxRadiusKm: number | null = null;
  sort = 'best_match';

  readonly availabilityOptions = [
    { value: '', label: 'Any availability' },
    { value: 'WEEKDAYS', label: 'Weekdays' },
    { value: 'WEEKENDS', label: 'Weekends' },
    { value: 'EVENINGS', label: 'Evenings' },
    { value: 'FLEXIBLE', label: 'Flexible' }
  ];
  readonly availabilityWindowOptions = [
    { value: '', label: 'Any time window' },
    { value: 'MORNING', label: 'Morning' },
    { value: 'AFTERNOON', label: 'Afternoon' },
    { value: 'EVENING', label: 'Evening' },
    { value: 'SATURDAY', label: 'Saturday' },
    { value: 'SUNDAY', label: 'Sunday' }
  ];

  readonly sortOptions = [
    { value: 'best_match', label: 'Best match' },
    { value: 'rating', label: 'Top rated' },
    { value: 'price_asc', label: 'Lowest rate' },
    { value: 'price_desc', label: 'Highest rate' },
    { value: 'tasks', label: 'Most completed jobs' }
  ];

  loadingCategories = true;
  loadingTaskers = true;
  error = '';

  constructor(
    private api: ApiService,
    private route: ActivatedRoute,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.loadCategories();

    this.route.queryParamMap.subscribe((params) => {
      this.selectedCategory = params.get('category') || '';
      this.search = params.get('search') || '';
      this.city = params.get('city') || '';
      this.parish = params.get('parish') || '';
      this.availability = params.get('availability') || '';
      this.availabilityWindow = params.get('availability_window') || '';
      this.maxRadiusKm = params.get('max_radius_km') ? Number(params.get('max_radius_km')) : null;
      this.sort = params.get('sort') || 'best_match';
      this.loadTaskers();
    });
  }

  loadCategories(): void {
    this.api.getTaskerCategories().subscribe({
      next: (data) => {
        this.categories = data;
        this.loadingCategories = false;
      },
      error: () => {
        this.categories = [];
        this.loadingCategories = false;
      }
    });
  }

  loadTaskers(): void {
    this.loadingTaskers = true;
    this.error = '';

    this.api
      .getTaskers({
        category: this.selectedCategory || undefined,
        search: this.search.trim() || undefined,
        city: this.city.trim() || undefined,
        parish: this.parish.trim() || undefined,
        availability: this.availability || undefined,
        availability_window: this.availabilityWindow || undefined,
        max_radius_km: this.maxRadiusKm ?? undefined,
        sort: this.sort || undefined
      })
      .subscribe({
        next: (data) => {
          this.taskers = data;
          this.loadingTaskers = false;
        },
        error: () => {
          this.error = 'Failed to load taskers.';
          this.loadingTaskers = false;
        }
      });
  }

  applyFilters(): void {
    const queryParams: any = {};
    if (this.selectedCategory) queryParams.category = this.selectedCategory;
    if (this.search.trim()) queryParams.search = this.search.trim();
    if (this.city.trim()) queryParams.city = this.city.trim();
    if (this.parish.trim()) queryParams.parish = this.parish.trim();
    if (this.availability) queryParams.availability = this.availability;
    if (this.availabilityWindow) queryParams.availability_window = this.availabilityWindow;
    if (this.maxRadiusKm !== null && this.maxRadiusKm !== undefined && this.maxRadiusKm !== 0) {
      queryParams.max_radius_km = this.maxRadiusKm;
    }
    if (this.sort && this.sort !== 'best_match') queryParams.sort = this.sort;

    this.router.navigate(['/taskers'], { queryParams });
  }

  selectCategory(slug: string): void {
    this.selectedCategory = slug;
    this.applyFilters();
  }

  clearFilters(): void {
    this.selectedCategory = '';
    this.search = '';
    this.city = '';
    this.parish = '';
    this.availability = '';
    this.availabilityWindow = '';
    this.maxRadiusKm = null;
    this.sort = 'best_match';
    this.router.navigate(['/taskers']);
  }

  getAvailabilityLabel(value: string): string {
    const match = this.availabilityOptions.find((option) => option.value === value);
    return match?.label || 'Flexible';
  }

  getReviewSummary(tasker: any): string {
    const reviewCount = Number(tasker?.review_count || 0);
    if (reviewCount <= 0) return 'No reviews yet';
    if (reviewCount === 1) return '1 verified review';
    return `${reviewCount} verified reviews`;
  }

  getAvailabilityWindowsLabel(tasker: any): string {
    const windows = Array.isArray(tasker?.availability_windows) ? tasker.availability_windows : [];
    if (!windows.length) return 'Flexible timing';

    const labels = windows
      .map((value: string) => this.availabilityWindowOptions.find((option) => option.value === value)?.label || value)
      .filter(Boolean);

    return labels.join(', ');
  }

  getImageUrl(path: string): string {
    if (!path) return '';
    if (path.startsWith('http') || path.startsWith('/assets/')) return path;
    return environment.apiUrl.replace('/api', '') + path;
  }
}
