import { Component, OnInit } from '@angular/core';
import { ApiService } from '../../services/api.service';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-marketplace',
  templateUrl: './marketplace.component.html',
  styleUrls: ['./marketplace.component.css']
})
export class MarketplaceComponent implements OnInit {

  tools: any[] = [];
  filteredTools: any[] = [];

  search = '';
  typeFilter: 'ALL' | 'RENT' | 'SALE' = 'ALL';

  constructor(private api: ApiService) {}

  ngOnInit(): void {
    this.api.getTools().subscribe(data => {
      this.tools = data as any[];
      this.applyFilters();
    });
  }

  applyFilters() {
    const s = this.search.toLowerCase().trim();

    this.filteredTools = this.tools.filter(tool => {
      const matchesSearch =
        !s ||
        (tool.name || '').toLowerCase().includes(s) ||
        (tool.description || '').toLowerCase().includes(s);

      const matchesType =
        this.typeFilter === 'ALL' || tool.type === this.typeFilter;

      return matchesSearch && matchesType;
    });
  }

  getImageUrl(path: string): string {
    return environment.apiUrl.replace('/api', '') + path;
  }
}
