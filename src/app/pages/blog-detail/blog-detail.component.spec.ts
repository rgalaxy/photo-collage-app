import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { BlogService } from '../../services/blog.service';
import { BlogDetailComponent } from './blog-detail.component';

describe('BlogDetailComponent', () => {
  let component: BlogDetailComponent;
  let fixture: ComponentFixture<BlogDetailComponent>;

  beforeEach(async () => {
    // never fetch from Contentful in a test
    const blog = jasmine.createSpyObj('BlogService', ['getPostBySlug']);
    blog.getPostBySlug.and.resolveTo(undefined);

    await TestBed.configureTestingModule({
      imports: [BlogDetailComponent],
      providers: [provideRouter([]), { provide: BlogService, useValue: blog }],
    })
    .compileComponents();
    
    fixture = TestBed.createComponent(BlogDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
