# PSI 현장 위험관리 시스템

**한 줄에서, 현장 전체로.** PSI는 근로자가 직접 쓴 위험 기록을 관리자의 확인·조치, 다음 교육과 현장 재확인으로 잇는 현장 위험관리 시스템입니다.

공개 소개·가상 체험은 `/psi`, 운영 화면은 `/`, 사진점검 체험은 `/product`에서 엽니다.

## 로컬 실행

1. Node.js 22.13 이상을 설치합니다.
2. `npm install`을 실행합니다.
3. `.env.local`에 필요한 환경변수를 설정합니다.
4. `npm run dev`로 실행합니다.

배포 전에는 `npm run verify:release`로 형식 검사, 자동 테스트, 제품 기준 검사와 빌드를 확인합니다.

## 현재 기준 문서

- 제품 가치·디자인·출시 기준: [docs/PSI_PRODUCT_VALUE_AND_DESIGN_BLUEPRINT_2026-08-21.md](docs/PSI_PRODUCT_VALUE_AND_DESIGN_BLUEPRINT_2026-08-21.md)
- 운영: [ADMIN_OPERATION_GUIDE.md](ADMIN_OPERATION_GUIDE.md)
- 배포 환경: [DEPLOYMENT_ENV_CHECKLIST.md](DEPLOYMENT_ENV_CHECKLIST.md)
- 검증: [VERIFICATION.md](VERIFICATION.md)
- OCR 운영 확인: [OCR_ANALYSIS_VERIFICATION.md](OCR_ANALYSIS_VERIFICATION.md)
- 문자·MMS 설정: [SMS_MMS_SETUP.md](SMS_MMS_SETUP.md)
- 브랜드 문구: [PSI_BRAND_VOICE_GUIDE.md](PSI_BRAND_VOICE_GUIDE.md)
- 역할별 UX 문구: [PSI_ROLE_BASED_UX_COPY_GUIDE.md](PSI_ROLE_BASED_UX_COPY_GUIDE.md)
- 제품화 이전 실행계획: [docs/PSI_보강사항_검증_실행계획_2026-07-14.md](docs/PSI_보강사항_검증_실행계획_2026-07-14.md)
- 개발 원칙: [docs/PSI_DEVELOPMENT_GUARDRAILS.md](docs/PSI_DEVELOPMENT_GUARDRAILS.md)

과거 계획, 완료 보고, 회차별 인계 문서는 [docs/archive/root-history](docs/archive/root-history)에 보존합니다. 특허, 감사, 마이그레이션, 운영 보고 자료는 기존 전용 폴더에서 관리합니다.
