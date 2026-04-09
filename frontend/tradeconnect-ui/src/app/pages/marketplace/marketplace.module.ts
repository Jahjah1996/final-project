import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';

import { MarketplaceRoutingModule } from './marketplace-routing.module';
import { MarketplaceComponent } from './marketplace.component';

@NgModule({
  declarations: [MarketplaceComponent],
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    MarketplaceRoutingModule
  ]
})
export class MarketplaceModule { }
