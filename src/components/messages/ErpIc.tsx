import React from 'react';

/* ------------------------------ the ERP's small icons ------------------------------ */

export function ErpIc({ name }: { name: string }) {
  const c = { width: 15, height: 15, viewBox: '0 0 16 16', 'aria-hidden': true, className: 'erp-ic' } as any;
  switch (name) {
    case 'inbox':
      return (
        <svg {...c}>
          <path d="M2 9l2-6h8l2 6v4H2z" fill="#F7C948" stroke="#B8860B" strokeWidth=".8" />
          <path d="M2 9h3.5l1 1.6h3L10.5 9H14" fill="none" stroke="#8B6508" strokeWidth=".9" />
          <path d="M8 2v4M6.4 4.6L8 6.2l1.6-1.6" stroke="#2E7D32" strokeWidth="1.2" fill="none" />
        </svg>
      );
    case 'save':
      return (
        <svg {...c}>
          <rect x="2" y="2" width="12" height="12" rx="1.2" fill="#3F5F8F" />
          <rect x="4.5" y="2.5" width="7" height="4" fill="#E8EEF7" />
          <rect x="4" y="9" width="8" height="4.5" fill="#fff" />
        </svg>
      );
    case 'unread':
    case 'pending':
      return (
        <svg {...c}>
          <rect x="1.5" y="3.5" width="13" height="9" rx="1" fill={name === 'unread' ? '#FFE08A' : '#FFD27F'} stroke="#C29012" strokeWidth=".8" />
          <path d="M2 4.2L8 8.6l6-4.4" fill="none" stroke="#9C6F00" strokeWidth=".9" />
          {name === 'pending' && <circle cx="12.5" cy="11.5" r="3" fill="#43A047" />}
        </svg>
      );
    case 'look':
      return (
        <svg {...c}>
          <rect x="1.5" y="2" width="13" height="11" rx="1" fill="#fff" stroke="#3F69AE" strokeWidth=".9" />
          <rect x="1.5" y="2" width="13" height="3" fill="#6B93D0" />
          <rect x="3" y="7" width="4" height="4.5" fill="#F7C948" />
          <path d="M8.5 7.5h4.5M8.5 9.5h4.5M8.5 11.5h3" stroke="#3F5F8F" strokeWidth=".9" />
        </svg>
      );
    case 'font':
      return (
        <svg {...c}>
          <path d="M1.5 13L5 3h1.4l3.5 10M3 9.5h5" fill="none" stroke="#15325C" strokeWidth="1.5" />
          <path d="M10 13l2.3-6.5h.9L15.5 13M11 11h3.5" fill="none" stroke="#1F5FBF" strokeWidth="1.2" />
        </svg>
      );
    case 'rows':
      return (
        <svg {...c}>
          <path d="M5 3h9.5M5 8h9.5M5 13h9.5" stroke="#3F5F8F" strokeWidth="1.3" />
          <path d="M2.5 2v12M1 3.5l1.5-1.5L4 3.5M1 12.5L2.5 14 4 12.5" fill="none" stroke="#2E7D32" strokeWidth="1.1" />
        </svg>
      );
    case 'colors':
      return (
        <svg {...c}>
          <circle cx="5.5" cy="6" r="3.6" fill="#E53935" opacity=".85" />
          <circle cx="10.5" cy="6" r="3.6" fill="#1E88E5" opacity=".85" />
          <circle cx="8" cy="10.2" r="3.6" fill="#43A047" opacity=".85" />
        </svg>
      );
    case 'refresh':
      return (
        <svg {...c}>
          <path d="M13 8a5 5 0 1 1-1.5-3.6" fill="none" stroke="#2E7D32" strokeWidth="1.8" />
          <path d="M12.6 1.6v3.6H9" fill="none" stroke="#2E7D32" strokeWidth="1.8" />
        </svg>
      );
    case 'sent':
      return (
        <svg {...c}>
          <rect x="1.5" y="5" width="11" height="8" rx="1" fill="#FFE08A" stroke="#C29012" strokeWidth=".8" />
          <path d="M9 2.5h5v5" fill="none" stroke="#1565C0" strokeWidth="1.6" />
          <path d="M14 2.5L8.5 8" stroke="#1565C0" strokeWidth="1.6" />
        </svg>
      );
    case 'flag':
      return (
        <svg {...c}>
          <path d="M3.5 14V2" stroke="#2E7D32" strokeWidth="1.4" />
          <path d="M4 2.5h8l-2 3 2 3H4z" fill="#66BB6A" stroke="#2E7D32" strokeWidth=".7" />
        </svg>
      );
    case 'approve':
    case 'tick':
      return (
        <svg {...c}>
          <rect x="1.5" y="1.5" width="13" height="13" rx="1.5" fill={name === 'tick' ? '#E8F3E2' : '#fff'} stroke="#7FA9D9" strokeWidth=".8" />
          <path d="M4 8.2l2.6 2.6L12.4 5" fill="none" stroke="#43A047" strokeWidth="2" />
        </svg>
      );
    case 'tickbig':
      return (
        <svg {...c} width="22" height="22">
          <path d="M3 8.4l3.4 3.4L13.4 4" fill="none" stroke="#2E7D32" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'reject':
      return (
        <svg {...c} width="22" height="22">
          <circle cx="8" cy="8" r="6" fill="none" stroke="#D84315" strokeWidth="2.2" />
          <path d="M3.8 12.2l8.4-8.4" stroke="#D84315" strokeWidth="2.2" />
        </svg>
      );
    case 'chat':
      return (
        <svg {...c} width="22" height="22">
          <ellipse cx="7" cy="8" rx="6" ry="4.5" fill="#64B5F6" stroke="#1565C0" strokeWidth=".7" />
          <circle cx="4.5" cy="8" r=".9" fill="#fff" />
          <circle cx="7" cy="8" r=".9" fill="#fff" />
          <circle cx="9.5" cy="8" r=".9" fill="#fff" />
          <circle cx="12.5" cy="4" r="3" fill="#43A047" />
          <path d="M12.5 2.4v3.2M10.9 4h3.2" stroke="#fff" strokeWidth="1.1" />
        </svg>
      );
    case 'archive':
      return (
        <svg {...c} width={c.width} height={c.height}>
          <rect x="2" y="2" width="12" height="12" rx="1.5" fill="#455A64" />
          <path d="M5 5l6 6M11 5l-6 6" stroke="#fff" strokeWidth="1.3" />
        </svg>
      );
    case 'clip':
      return (
        <svg {...c} width="22" height="22">
          <path d="M10.5 4.5L5.2 9.8a1.6 1.6 0 0 0 2.3 2.3l5.6-5.6a2.8 2.8 0 0 0-4-4L3.4 8.2" fill="none" stroke="#1565C0" strokeWidth="1.3" strokeLinecap="round" />
        </svg>
      );
    case 'bell':
      return (
        <svg {...c}>
          <path d="M8 2.2a4 4 0 0 1 4 4v3l1.4 2H2.6L4 9.2v-3a4 4 0 0 1 4-4z" fill="#FFCA28" stroke="#C49000" strokeWidth=".7" />
          <circle cx="8" cy="13" r="1.4" fill="#C49000" />
        </svg>
      );
    case 'mobile':
      return (
        <svg {...c}>
          <rect x="4" y="1.5" width="8" height="13" rx="1.4" fill="#fff" stroke="#3F5F8F" strokeWidth="1" />
          <rect x="5.4" y="3.2" width="5.2" height="8" fill="#BBD3F2" />
        </svg>
      );
    case 'team':
    case 'user':
      return (
        <svg {...c}>
          <circle cx="8" cy="5" r="3" fill="#F4A261" stroke="#B5651D" strokeWidth=".6" />
          <path d="M2.5 14.5c0-3.2 2.4-5 5.5-5s5.5 1.8 5.5 5z" fill={name === 'team' ? '#5C6BC0' : '#C0392B'} />
        </svg>
      );
    case 'col':
      return (
        <svg {...c}>
          <rect x="2" y="2" width="12" height="12" rx="1.2" fill="#fff" stroke="#7FA9D9" strokeWidth=".8" />
          <path d="M4.2 8.2l2.4 2.4L11.8 5.4" fill="none" stroke="#43A047" strokeWidth="1.6" />
        </svg>
      );
    case 'dot':
      return (
        <svg {...c}>
          <circle cx="8" cy="8" r="6" fill="#E53935" stroke="#fff" strokeWidth="1.4" />
          <circle cx="8" cy="8" r="2" fill="#fff" />
        </svg>
      );
    default:
      return null;
  }
}
