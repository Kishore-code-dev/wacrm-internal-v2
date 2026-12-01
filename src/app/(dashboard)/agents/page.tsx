'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Bot, Sparkles, Settings2, BarChart3, Lightbulb } from 'lucide-react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { AiPlayground } from '@/components/agents/ai-playground';
import { AiUsageCard } from '@/components/agents/ai-usage';
import { AiConfig } from '@/components/settings/ai-config';
import { WorkforceCenter } from '@/components/agents/workforce-center';
import { useAuth } from '@/hooks/use-auth';
import { canEditSettings } from '@/lib/auth/roles';

type Tab = 'workforce' | 'recommendations' | 'playground' | 'setup' | 'usage';

export default function AgentsPage() {
  const t = useTranslations('Agents');
  const { accountRole } = useAuth();
  const canViewUsage = accountRole ? canEditSettings(accountRole) : false;
  const [tab, setTab] = useState<Tab>('workforce');

  return (
    <div>
      <div className="flex items-center gap-2">
        <Bot className="h-6 w-6 text-primary" />
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {t('title')} &amp; Business Assistant
        </h1>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {t('description')} Execute operational CRM commands, review AI recommendations, and manage knowledge base agents.
      </p>

      <Tabs
        value={tab}
        onValueChange={(v) => setTab(v as Tab)}
        className="mt-6"
      >
        <TabsList className="flex-wrap h-auto gap-1">
          <TabsTrigger value="workforce">
            <Bot className="mr-1.5 h-4 w-4" /> AI Workforce &amp; Assistant
          </TabsTrigger>
          <TabsTrigger value="recommendations">
            <Lightbulb className="mr-1.5 h-4 w-4" /> Recommendations
          </TabsTrigger>
          <TabsTrigger value="playground">
            <Sparkles className="mr-1.5 h-4 w-4" /> {t('tabPlayground')}
          </TabsTrigger>
          <TabsTrigger value="setup">
            <Settings2 className="mr-1.5 h-4 w-4" /> {t('tabSetup')}
          </TabsTrigger>
          {canViewUsage && (
            <TabsTrigger value="usage">
              <BarChart3 className="mr-1.5 h-4 w-4" /> {t('tabUsage')}
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="workforce" className="mt-4">
          <WorkforceCenter defaultSection="assistant" />
        </TabsContent>

        <TabsContent value="recommendations" className="mt-4">
          <WorkforceCenter defaultSection="recommendations" />
        </TabsContent>

        <TabsContent value="playground" className="mt-4">
          <AiPlayground onGoToSetup={() => setTab('setup')} />
        </TabsContent>

        <TabsContent value="setup" className="mt-4">
          <AiConfig />
        </TabsContent>

        {canViewUsage && (
          <TabsContent value="usage" className="mt-4">
            <AiUsageCard />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
