import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert,
  Breadcrumb,
  Breadcrumbs,
  Card,
  Collapse,
  CollapseGroup,
  CustomTooltipTrigger,
  Drawer,
  EmptyState,
  IconButton,
  PageHeader,
  Pill,
  SelectField,
  SelectPillter,
  Skeleton,
  Text,
  Tooltip,
} from '@capra/core';
import { ArrowUpRightFromSquare, Edge, Search, Stream } from '@capra/icons';
import type { Product } from '../../backend/lib/minder.ts';
import { useReport } from '../report';
import { useHostTheme } from '../host-theme';
import { useGroup } from '../group';
import {
  analyzePackPipelines,
  fetchPackPipelines,
  type AnalyzedFunction,
  type AnalyzedPipeline,
  type PackAnalysis,
} from '../lib/pipeline-analysis';

const PRODUCT_ICONS: Record<Product, React.ComponentType> = { stream: Stream, edge: Edge, search: Search, lake: Search };

export default function PackAnalyzerPage() {
  const theme = useHostTheme();
  const { report, isLoading } = useReport();
  const { groups } = useGroup();
  const [searchParams] = useSearchParams();

  const [selectedGroup, setSelectedGroup] = useState<string | null>(searchParams.get('group'));
  const [selectedPack, setSelectedPack] = useState<string | null>(searchParams.get('pack'));
  const [analysis, setAnalysis] = useState<PackAnalysis | null>(null);
  const [isFetching, setIsFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const didAutoFetch = useRef(false);

  const [pipelineFilter, setPipelineFilter] = useState<string[]>([]);
  const [drawerPipeline, setDrawerPipeline] = useState<AnalyzedPipeline | null>(null);

  const allPacks = useMemo(() => report?.allPacks ?? [], [report?.allPacks]);

  const groupOptions = useMemo(() => {
    const seen = new Set<string>();
    for (const p of allPacks) {
      seen.add(p.group);
    }
    return groups
      .filter((g) => seen.has(g.id))
      .map((g) => {
        const Icon = PRODUCT_ICONS[g.product];
        return { id: g.id, label: `${g.name || g.id}`, product: g.product, icon: Icon };
      });
  }, [allPacks, groups]);

  const packOptions = useMemo(() => {
    if (!selectedGroup) return [];
    const seen = new Map<string, string>();
    for (const p of allPacks) {
      if (p.group === selectedGroup && !seen.has(p.packId)) {
        seen.set(p.packId, p.name);
      }
    }
    return [...seen.entries()]
      .map(([id, name]) => ({ id, label: name }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [allPacks, selectedGroup]);

  const fetchAnalysis = useCallback(async (groupId: string, packId: string) => {
    setIsFetching(true);
    setFetchError(null);
    setAnalysis(null);
    setPipelineFilter([]);
    try {
      const pipelines = await fetchPackPipelines(window.CRIBL_API_URL, groupId, packId);
      setAnalysis(analyzePackPipelines(pipelines));
    } catch (err) {
      setFetchError((err as Error).message);
    } finally {
      setIsFetching(false);
    }
  }, []);

  useEffect(() => {
    if (didAutoFetch.current || !selectedGroup || !selectedPack || allPacks.length === 0) return;
    const hasGroup = allPacks.some((p) => p.group === selectedGroup);
    const hasPack = allPacks.some((p) => p.group === selectedGroup && p.packId === selectedPack);
    if (hasGroup && hasPack) {
      didAutoFetch.current = true;
      void fetchAnalysis(selectedGroup, selectedPack);
    }
  }, [allPacks, selectedGroup, selectedPack, fetchAnalysis]);

  const selectedPackName = useMemo(() => {
    if (!selectedPack) return '';
    return packOptions.find((p) => p.id === selectedPack)?.label ?? selectedPack;
  }, [selectedPack, packOptions]);

  const pipelineFilterOptions = useMemo(() => {
    if (!analysis) return [];
    return analysis.pipelines.map((p) => ({ label: p.id, value: p.id }));
  }, [analysis]);

  const visiblePipelines = useMemo(() => {
    if (!analysis) return [];
    if (pipelineFilter.length === 0) return analysis.pipelines;
    const allowed = new Set(pipelineFilter);
    return analysis.pipelines.filter((p) => allowed.has(p.id));
  }, [analysis, pipelineFilter]);

  return (
    <>
      <div className="page-header">
        <PageHeader
          breadcrumbs={
            <Breadcrumbs>
              <Breadcrumb>Pack Analyzer</Breadcrumb>
            </Breadcrumbs>
          }
        />
      </div>
      <div className="page-grid">
        <div className="span-12">
          <div className="analyzer-pickers">
            <div className="analyzer-picker">
              <SelectField
                label="Worker Group / Fleet"
                placeholder="Select a group"
                items={groupOptions}
                canSearch
                searchPlaceholder="Search groups"
                value={selectedGroup ?? undefined}
                onChange={(val: unknown) => {
                  const v = val ? String(val) : null;
                  setSelectedGroup(v);
                  setSelectedPack(null);
                  setAnalysis(null);
                  setFetchError(null);
                  setPipelineFilter([]);
                }}
              />
            </div>
            <div className="analyzer-picker">
              <SelectField
                label="Installed pack"
                placeholder={selectedGroup ? 'Select a pack' : 'Select a group first'}
                items={packOptions}
                canSearch
                searchPlaceholder="Search packs"
                value={selectedPack ?? undefined}
                disabled={!selectedGroup}
                onChange={(val: unknown) => {
                  const v = val ? String(val) : null;
                  setSelectedPack(v);
                  if (selectedGroup && v) {
                    void fetchAnalysis(selectedGroup, v);
                  } else {
                    setAnalysis(null);
                    setFetchError(null);
                    setPipelineFilter([]);
                  }
                }}
              />
            </div>
          </div>
        </div>

        {!isLoading && report && allPacks.length === 0 && (
          <div className="span-12">
            <Alert appearance="info" title="Pack data not available yet">
              Click <strong>Check now</strong> on the Packs or Pack Locator page to scan your Worker Groups and Fleets.
            </Alert>
          </div>
        )}

        {isFetching && (
          <div className="span-12 stack">
            <Skeleton paragraph={{ rows: 2 }} />
            <Skeleton paragraph={{ rows: 6 }} />
          </div>
        )}

        {fetchError && (
          <div className="span-12">
            <Alert appearance="danger" title="Could not load pipelines">
              {fetchError}
            </Alert>
          </div>
        )}

        {analysis && !isFetching && (
          <>
            <div className="span-12">
              <Card>
                <Card.Header>
                  <Card.Title>{selectedPackName}</Card.Title>
                </Card.Header>
                <Card.Content>
                  <div className="stack-sm">
                    <div className="row">
                      <Text variant="body-sm-normal" color="subtle">
                        {`${analysis.totalPipelines} ${analysis.totalPipelines === 1 ? 'pipeline' : 'pipelines'}, ${analysis.totalFunctions} active ${analysis.totalFunctions === 1 ? 'function' : 'functions'}`}
                      </Text>
                    </div>
                    {analysis.allCategories.length > 0 && (
                      <div className="row wrap">
                        {analysis.allCategories.map((cat) => (
                          <Pill key={cat.key}>{cat.label}</Pill>
                        ))}
                      </div>
                    )}
                    {analysis.totalPipelines === 0 && (
                      <Text variant="body-sm-normal" color="subtle">
                        This pack has no pipelines.
                      </Text>
                    )}
                  </div>
                </Card.Content>
              </Card>
            </div>

            {analysis.pipelines.length > 0 && (
              <div className="span-12 stack">
                <div className="row">
                  <SelectPillter
                    label="Filter Pipelines"
                    multiSelect
                    options={pipelineFilterOptions}
                    selectedValues={pipelineFilter}
                    onChange={setPipelineFilter}
                    onClear={() => setPipelineFilter([])}
                    showFilter={pipelineFilterOptions.length >= 6}
                  />
                </div>

                <CollapseGroup defaultExpandedKeys={visiblePipelines.map((p) => p.id)}>
                  {visiblePipelines.map((pipeline) => (
                    <Collapse
                      key={pipeline.id}
                      id={pipeline.id}
                      title={pipeline.id}
                      headerTrailingContentSlot={
                        <div className="row wrap">
                          {pipeline.categories.map((cat) => (
                            <Pill key={cat.key}>{cat.label}</Pill>
                          ))}
                          <Tooltip title="View details">
                            <IconButton
                              icon={ArrowUpRightFromSquare}
                              aria-label="View details"
                              size="sm"
                              onClick={(e: React.MouseEvent) => {
                                e.stopPropagation();
                                setDrawerPipeline(pipeline);
                              }}
                            />
                          </Tooltip>
                        </div>
                      }
                    >
                      <PipelineFlow pipeline={pipeline} />
                    </Collapse>
                  ))}
                </CollapseGroup>
              </div>
            )}
          </>
        )}

        {!selectedGroup && !isLoading && groupOptions.length > 0 && (
          <div className="span-12">
            <EmptyState
              size="lg"
              illustration="EmptyFolder"
              theme={theme}
              title="Select a group and pack"
              description="Choose a Worker Group or Fleet, then select an installed pack to see what its pipelines do."
            />
          </div>
        )}

        {selectedGroup && !selectedPack && !isLoading && (
          <div className="span-12">
            <EmptyState
              size="lg"
              illustration="EmptyFolder"
              theme={theme}
              title="Select a pack"
              description="Choose an installed pack to analyze its pipelines."
            />
          </div>
        )}
      </div>

      <Drawer
        isOpen={drawerPipeline !== null}
        onClose={() => setDrawerPipeline(null)}
        title={drawerPipeline?.id ?? ''}
        width={640}
      >
        {drawerPipeline && <PipelineDetail pipeline={drawerPipeline} />}
      </Drawer>
    </>
  );
}

// ---------------------------------------------------------------------------
// Pipeline flow (horizontal diagram)

function PipelineFlow({ pipeline }: { pipeline: AnalyzedPipeline }) {
  if (pipeline.functions.length === 0) {
    return (
      <div className="pipeline-flow-empty">
        <Text variant="body-sm-normal" color="subtle">
          No functions in this pipeline.
        </Text>
      </div>
    );
  }

  return (
    <div className="pipeline-flow-wrap">
      {pipeline.description && (
        <Text variant="body-sm-normal" color="subtle">
          {pipeline.description}
        </Text>
      )}
      <div className="pipeline-flow">
        {pipeline.functions.map((fn, i) => (
          <Fragment key={`${fn.id}-${i}`}>
            {i > 0 && <FlowArrow />}
            <FlowNode fn={fn} />
          </Fragment>
        ))}
      </div>
    </div>
  );
}

function FlowNode({ fn }: { fn: AnalyzedFunction }) {
  const tooltipText = fn.authorDescription ?? fn.description;

  return (
    <Tooltip title={tooltipText}>
      <CustomTooltipTrigger>
        <div
          className={`flow-node flow-node-${fn.category.key}${fn.disabled ? ' flow-node-disabled' : ''}`}
          tabIndex={0}
        >
          <Text variant="body-sm-semibold">
            {fn.id}
          </Text>
          <Text variant="body-xs-normal" color="subtle">
            {fn.category.label}
            {fn.disabled ? ' (off)' : ''}
          </Text>
        </div>
      </CustomTooltipTrigger>
    </Tooltip>
  );
}

function FlowArrow() {
  return (
    <svg className="flow-arrow" width="24" height="16" viewBox="0 0 24 16" fill="none" aria-hidden="true">
      <path
        d="M0 8h20M16 3l5 5-5 5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Pipeline detail drawer

function PipelineDetail({ pipeline }: { pipeline: AnalyzedPipeline }) {
  return (
    <div className="stack">
      {pipeline.description && (
        <Text variant="body-sm-normal" color="subtle">
          {pipeline.description}
        </Text>
      )}
      <div className="row wrap">
        {pipeline.categories.map((cat) => (
          <Pill key={cat.key}>{cat.label}</Pill>
        ))}
      </div>
      <Text variant="body-sm-normal" color="subtle">
        {`${pipeline.totalFunctions} ${pipeline.totalFunctions === 1 ? 'function' : 'functions'}, ${pipeline.activeFunctions} active`}
      </Text>

      <div className="stack-sm">
        {pipeline.functions.map((fn, i) => (
          <div
            key={`${fn.id}-${i}`}
            className={`detail-fn-row detail-fn-${fn.category.key}${fn.disabled ? ' detail-fn-disabled' : ''}`}
          >
            <div className="detail-fn-header">
              <div className="row">
                <Text variant="body-sm-semibold">{fn.id}</Text>
                {fn.disabled && (
                  <Pill appearance="warning">disabled</Pill>
                )}
              </div>
              <Pill>{fn.category.label}</Pill>
            </div>
            <Text variant="body-sm-normal" color="subtle">
              {fn.authorDescription ?? fn.description}
            </Text>
            {fn.authorDescription && fn.authorDescription !== fn.description && (
              <Text variant="body-xs-normal" color="subtle">
                Type: {fn.description}
              </Text>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
