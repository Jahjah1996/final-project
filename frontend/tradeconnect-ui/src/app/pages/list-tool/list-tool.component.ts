import { Component } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from '../../services/api.service';

@Component({
  selector: 'app-list-tool',
  templateUrl: './list-tool.component.html',
  styleUrls: ['./list-tool.component.css']
})
export class ListToolComponent {
  name = '';
  description = '';
  price: number | null = null;
  type: 'RENT' | 'SALE' = 'RENT';

  selectedFile: File | null = null;
  imagePreview: string | null = null;

  isSubmitting = false;
  errorMsg = '';

  constructor(private api: ApiService, private router: Router) {}

  onFileSelected(event: any): void {
    const file = event.target.files[0];
    if (file) {
      this.selectedFile = file;
      this.imagePreview = URL.createObjectURL(file);
    }
  }

  submit(): void {
    this.errorMsg = '';

    if (!this.name.trim() || !this.description.trim() || this.price === null) {
      this.errorMsg = 'Please fill out Name, Description, and Price.';
      return;
    }

    this.isSubmitting = true;

    if (this.selectedFile) {
      this.api.uploadFile(this.selectedFile).subscribe({
        next: (res) => this.saveTool(res.url),
        error: () => {
          this.isSubmitting = false;
          this.errorMsg = 'Failed to upload image. Please try again.';
        }
      });
    } else {
      this.saveTool(null);
    }
  }

  private saveTool(imageUrl: string | null): void {
    this.api.addTool({
      name: this.name.trim(),
      description: this.description.trim(),
      price: this.price!,
      type: this.type,
      image_url: imageUrl || undefined
    }).subscribe({
      next: () => {
        this.isSubmitting = false;
        this.router.navigate(['/marketplace']);
      },
      error: () => {
        this.isSubmitting = false;
        this.errorMsg = 'Failed to list tool. Please try again.';
      }
    });
  }
}
