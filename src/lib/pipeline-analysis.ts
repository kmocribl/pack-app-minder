import { getJson, itemsOf } from '../../backend/lib/minder.ts';

// ---------------------------------------------------------------------------
// Types

export interface PipelineFunction {
  id: string;
  disabled?: boolean;
  description?: string;
  filter?: string;
  conf?: Record<string, unknown>;
}

export interface Pipeline {
  id: string;
  conf?: {
    description?: string;
    functions?: PipelineFunction[];
    output?: string;
    streamtags?: string[];
    groups?: Record<string, { name: string }>;
  };
}

export interface FunctionCategory {
  key: string;
  label: string;
}

export interface AnalyzedFunction {
  id: string;
  category: FunctionCategory;
  description: string;
  disabled: boolean;
  authorDescription?: string;
}

export interface AnalyzedPipeline {
  id: string;
  description?: string;
  functions: AnalyzedFunction[];
  categories: FunctionCategory[];
  totalFunctions: number;
  activeFunctions: number;
}

export interface PackAnalysis {
  pipelines: AnalyzedPipeline[];
  allCategories: FunctionCategory[];
  totalPipelines: number;
  totalFunctions: number;
}

// ---------------------------------------------------------------------------
// Function type → category + human-readable label

const CATEGORIES: Record<string, FunctionCategory> = {
  parsing: { key: 'parsing', label: 'Parsing' },
  fields: { key: 'fields', label: 'Field Manipulation' },
  filtering: { key: 'filtering', label: 'Filtering' },
  sampling: { key: 'sampling', label: 'Sampling' },
  suppression: { key: 'suppression', label: 'Suppression' },
  masking: { key: 'masking', label: 'Masking' },
  enrichment: { key: 'enrichment', label: 'Enrichment' },
  routing: { key: 'routing', label: 'Routing' },
  serialization: { key: 'serialization', label: 'Serialization' },
  aggregation: { key: 'aggregation', label: 'Aggregation' },
  metrics: { key: 'metrics', label: 'Metrics' },
  otel: { key: 'otel', label: 'OpenTelemetry' },
  export: { key: 'export', label: 'Export' },
  notifications: { key: 'notifications', label: 'Notifications' },
  timestamp: { key: 'timestamp', label: 'Timestamp' },
  advanced: { key: 'advanced', label: 'Advanced' },
  windowing: { key: 'windowing', label: 'Windowing' },
};

const FUNCTION_MAP: Record<string, { category: FunctionCategory; description: string }> = {
  // Parsing
  serde: { category: CATEGORIES.parsing, description: 'Parses or serializes event data' },
  cef: { category: CATEGORIES.parsing, description: 'Parses CEF-formatted events' },
  event_breaker: { category: CATEGORIES.parsing, description: 'Breaks raw data into events' },
  grok: { category: CATEGORIES.parsing, description: 'Extracts fields using Grok patterns' },
  regex_extract: { category: CATEGORIES.parsing, description: 'Extracts fields with regex' },
  json_unroll: { category: CATEGORIES.parsing, description: 'Unrolls nested JSON arrays' },
  xml_unroll: { category: CATEGORIES.parsing, description: 'Unrolls XML elements' },
  unroll: { category: CATEGORIES.parsing, description: 'Unrolls array fields into events' },
  mv_expand: { category: CATEGORIES.parsing, description: 'Expands multi-value fields' },
  mv_pull: { category: CATEGORIES.parsing, description: 'Pulls values from multi-value fields' },

  // Field manipulation
  eval: { category: CATEGORIES.fields, description: 'Evaluates expressions and sets fields' },
  rename: { category: CATEGORIES.fields, description: 'Renames fields' },
  flatten: { category: CATEGORIES.fields, description: 'Flattens nested objects' },
  foldkeys: { category: CATEGORIES.fields, description: 'Folds object keys into values' },
  numerify: { category: CATEGORIES.fields, description: 'Converts string fields to numbers' },
  pivot: { category: CATEGORIES.fields, description: 'Pivots rows into columns' },

  // Filtering
  drop: { category: CATEGORIES.filtering, description: 'Drops events matching a condition' },
  regex_filter: { category: CATEGORIES.filtering, description: 'Filters events by regex match' },
  limit: { category: CATEGORIES.filtering, description: 'Limits event throughput' },

  // Sampling
  sampling: { category: CATEGORIES.sampling, description: 'Samples events at a fixed rate' },
  dynamic_sampling: { category: CATEGORIES.sampling, description: 'Dynamically adjusts sample rate' },

  // Suppression
  suppress: { category: CATEGORIES.suppression, description: 'Suppresses duplicate events' },
  distinct: { category: CATEGORIES.suppression, description: 'Keeps only distinct events' },

  // Masking
  mask: { category: CATEGORIES.masking, description: 'Masks sensitive field values' },
  sensitive_data_scanner: { category: CATEGORIES.masking, description: 'Scans and masks sensitive data' },

  // Enrichment
  lookup: { category: CATEGORIES.enrichment, description: 'Enriches events from a lookup table' },
  geoip: { category: CATEGORIES.enrichment, description: 'Adds geographic data from IP addresses' },
  dns_lookup: { category: CATEGORIES.enrichment, description: 'Resolves DNS names' },
  redis: { category: CATEGORIES.enrichment, description: 'Enriches from Redis' },
  sidlookup: { category: CATEGORIES.enrichment, description: 'Enriches from Splunk SID lookup' },
  externaldata: { category: CATEGORIES.enrichment, description: 'Enriches from external data sources' },

  // Routing
  clone: { category: CATEGORIES.routing, description: 'Clones events to multiple destinations' },
  send: { category: CATEGORIES.routing, description: 'Sends events to a destination' },
  chain: { category: CATEGORIES.routing, description: 'Chains to another pipeline' },

  // Serialization
  serialize: { category: CATEGORIES.serialization, description: 'Serializes events to a format' },
  pack: { category: CATEGORIES.serialization, description: 'Packs fields into _raw' },
  snmp_trap_serialize: { category: CATEGORIES.serialization, description: 'Serializes SNMP trap data' },

  // Aggregation
  aggregation: { category: CATEGORIES.aggregation, description: 'Aggregates events over time' },
  aggregate_metrics: { category: CATEGORIES.aggregation, description: 'Aggregates metric events' },
  rollup_metrics: { category: CATEGORIES.aggregation, description: 'Rolls up metric dimensions' },
  gen_stats: { category: CATEGORIES.aggregation, description: 'Generates statistics' },
  eventstats: { category: CATEGORIES.aggregation, description: 'Computes per-group statistics' },

  // Metrics
  publish_metrics: { category: CATEGORIES.metrics, description: 'Publishes internal metrics' },
  metrics_export: { category: CATEGORIES.metrics, description: 'Exports metrics' },
  drop_dimensions: { category: CATEGORIES.metrics, description: 'Drops metric dimensions' },
  metrics_time_range_gate: { category: CATEGORIES.metrics, description: 'Gates metrics by time range' },

  // OpenTelemetry
  otlp_logs: { category: CATEGORIES.otel, description: 'Converts to OpenTelemetry log format' },
  otlp_metrics: { category: CATEGORIES.otel, description: 'Converts to OpenTelemetry metrics' },
  otlp_traces: { category: CATEGORIES.otel, description: 'Converts to OpenTelemetry traces' },

  // Export
  lake_export: { category: CATEGORIES.export, description: 'Exports events to Cribl Lake' },
  search_engine_export: { category: CATEGORIES.export, description: 'Exports to Cribl Search' },

  // Notifications
  notify: { category: CATEGORIES.notifications, description: 'Sends a notification' },
  notifications: { category: CATEGORIES.notifications, description: 'Triggers notification targets' },
  notification_policies: { category: CATEGORIES.notifications, description: 'Applies notification policies' },

  // Timestamp
  auto_timestamp: { category: CATEGORIES.timestamp, description: 'Automatically extracts timestamps' },

  // Advanced
  code: { category: CATEGORIES.advanced, description: 'Runs custom JavaScript code' },
  handlebars: { category: CATEGORIES.advanced, description: 'Applies a Handlebars template' },

  // Windowing
  window: { category: CATEGORIES.windowing, description: 'Windows events over time' },
  join: { category: CATEGORIES.windowing, description: 'Joins events from multiple sources' },
  union: { category: CATEGORIES.windowing, description: 'Unions events from multiple sources' },
  sort: { category: CATEGORIES.windowing, description: 'Sorts events by field values' },

  // Detection
  detection_rules: { category: CATEGORIES.advanced, description: 'Runs detection rules against events' },

  // Search internals (included for completeness)
  local_search_datatype_parser: { category: CATEGORIES.parsing, description: 'Parses Search datatype' },
  local_search_datatype_schema_mapper: { category: CATEGORIES.parsing, description: 'Maps Search datatype schema' },
  local_search_ruleset_runner: { category: CATEGORIES.advanced, description: 'Runs Search rulesets' },
  local_search_schema_mapper: { category: CATEGORIES.parsing, description: 'Maps Search schema' },
  local_search_time_range_normalizer: { category: CATEGORIES.timestamp, description: 'Normalizes Search time ranges' },
  local_search_transformer: { category: CATEGORIES.advanced, description: 'Transforms Search events' },
  lakehouse_engine_metrics_normalizer: { category: CATEGORIES.metrics, description: 'Normalizes Lake metrics' },
  barcode: { category: CATEGORIES.advanced, description: 'Barcode processing' },
  store: { category: CATEGORIES.advanced, description: 'Stores events for later retrieval' },
};

// ---------------------------------------------------------------------------
// Analysis

function analyzeFunction(fn: PipelineFunction): AnalyzedFunction {
  const mapping = FUNCTION_MAP[fn.id];
  const category = mapping?.category ?? { key: 'unknown', label: 'Other' };
  const description = mapping?.description ?? `${fn.id} function`;
  return {
    id: fn.id,
    category,
    description,
    disabled: fn.disabled === true,
    authorDescription: fn.description || undefined,
  };
}

export function analyzePipeline(pipeline: Pipeline): AnalyzedPipeline {
  const functions = (pipeline.conf?.functions ?? [])
    .filter((fn) => fn.id !== 'comment')
    .map(analyzeFunction);

  const activeFunctions = functions.filter((f) => !f.disabled);
  const seen = new Set<string>();
  const categories: FunctionCategory[] = [];
  for (const fn of activeFunctions) {
    if (!seen.has(fn.category.key)) {
      seen.add(fn.category.key);
      categories.push(fn.category);
    }
  }

  return {
    id: pipeline.id,
    description: pipeline.conf?.description,
    functions,
    categories,
    totalFunctions: functions.length,
    activeFunctions: activeFunctions.length,
  };
}

export function analyzePackPipelines(pipelines: Pipeline[]): PackAnalysis {
  const analyzed = pipelines.map(analyzePipeline);
  const seen = new Set<string>();
  const allCategories: FunctionCategory[] = [];
  for (const p of analyzed) {
    for (const cat of p.categories) {
      if (!seen.has(cat.key)) {
        seen.add(cat.key);
        allCategories.push(cat);
      }
    }
  }
  return {
    pipelines: analyzed,
    allCategories,
    totalPipelines: analyzed.length,
    totalFunctions: analyzed.reduce((sum, p) => sum + p.activeFunctions, 0),
  };
}

// ---------------------------------------------------------------------------
// API

export async function fetchPackPipelines(apiBase: string, groupId: string, packId: string): Promise<Pipeline[]> {
  const url = `${apiBase}/m/${encodeURIComponent(groupId)}/p/${encodeURIComponent(packId)}/pipelines`;
  const data = await getJson<unknown>(url);
  return itemsOf<Pipeline>(data);
}
