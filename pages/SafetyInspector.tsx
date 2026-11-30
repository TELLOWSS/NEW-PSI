import React,{lazy,Suspense,useState} from 'react';
import InspectorQuickWorkspace from '../components/inspector/InspectorQuickWorkspace';
import type {RecordResumeEntry} from '../lib/inspector/recordResume';
import '../components/inspector/inspector.css';
import '../components/inspector/inspector-experience.css';
import '../components/inspector/inspector-quick.css';
import '../components/inspector/inspector-collab.css';
import '../components/inspector/inspector-refresh.css';

const InspectorAdvancedWorkspace=lazy(()=>import('./InspectorAdvancedWorkspace'));

export interface PhotoIssuePublishDraft {
    location?: string;
    type?: string;
    description: string;
    actionRequired?: string;
    riskLevel?: 'High' | 'Medium' | 'Low';
    imageBase64?: string;
    inspectionId?: string;
}

export default function SafetyInspector({
    onUnsavedChange,
    onPublishIssueToRegister,
}: {
    onUnsavedChange?: (dirty: boolean) => void;
    onPublishIssueToRegister?: (draft: PhotoIssuePublishDraft) => void;
} = {}) {
    const [view, setView] = useState<{ advanced: boolean; entry?: RecordResumeEntry }>({ advanced: false });
    return view.advanced
        ? <Suspense fallback={<p role="status">저장 기록을 준비합니다…</p>}><InspectorAdvancedWorkspace onUnsavedChange={onUnsavedChange} onQuick={() => setView({ advanced: false })} onResume={entry => setView({ advanced: false, entry })} /></Suspense>
        : <InspectorQuickWorkspace onUnsavedChange={onUnsavedChange} onPublishIssueToRegister={onPublishIssueToRegister} initialEntry={view.entry} onAdvanced={() => setView({ advanced: true })} />;
}
