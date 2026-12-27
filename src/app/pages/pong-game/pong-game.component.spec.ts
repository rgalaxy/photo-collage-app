import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SupabaseService } from '../../services/supabase.service';
import { PongGameComponent } from './pong-game.component';

describe('PongGameComponent', () => {
  let component: PongGameComponent;
  let fixture: ComponentFixture<PongGameComponent>;

  beforeEach(async () => {
    // never touch the real leaderboard from a test
    const supabase = jasmine.createSpyObj('SupabaseService', ['getPongHighScores']);
    supabase.getPongHighScores.and.resolveTo([]);

    await TestBed.configureTestingModule({
      imports: [PongGameComponent],
      providers: [provideRouter([]), { provide: SupabaseService, useValue: supabase }],
    })
    .compileComponents();
    
    fixture = TestBed.createComponent(PongGameComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
