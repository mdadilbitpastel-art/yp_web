import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import {
  applyConfirmedSave,
  EMPTY_JOB_FILTERS,
  filterJobs,
  type JobFilters,
  setCachedJobSaved,
  toSearchTerm,
  uniqueJobs,
} from "./jobList";

const a = { id: "a", saved_jobs: "0" };
const b = { id: "b", saved_jobs: "0" };

describe("jobList", () => {
  it("search term: trimmed, at least 2 characters", () => {
    expect([" dev ", "d", "   ", " d "].map(toSearchTerm)).toEqual(["dev", "", "", ""]);
  });

  it("keeps the first of two equal jobs", () => {
    expect(uniqueJobs([a, b, { ...a, saved_jobs: "1" }])).toEqual([a, b]);
  });

  it("sets the flag in every answer shape, and does not make old data fresh", () => {
    const qc = new QueryClient();
    const old = { updatedAt: 1000 };
    qc.setQueryData(["jobs", { search: "" }], { pages: [{ data: { result: [a, b], total_count: 2 } }] }, old);
    qc.setQueryData(["featured-jobs"], { pages: [{ result: [a] }] }, old);
    qc.setQueryData(["recommended-jobs-top", {}], { data: { result: [a] } }, old);
    qc.setQueryData(["job-details", "a"], { data: a }, old);
    qc.setQueryData(["similar-jobs", "b", 1], { jobs: [a] }, old);
    qc.setQueryData(["company-jobs", "c1", 1], { jobs: [a, b] }, old);
    qc.setQueryData(["companies-list"], { result: [a] }, old);
    setCachedJobSaved(qc, { jobId: "a", saved: true });
    const saved = { id: "a", saved_jobs: "1" };
    expect(qc.getQueryData(["jobs", { search: "" }])).toEqual({ pages: [{ data: { result: [saved, b], total_count: 2 } }] });
    expect(qc.getQueryData(["featured-jobs"])).toEqual({ pages: [{ result: [saved] }] });
    expect(qc.getQueryData(["recommended-jobs-top", {}])).toEqual({ data: { result: [saved] } });
    expect(qc.getQueryData(["job-details", "a"])).toEqual({ data: saved });
    expect(qc.getQueryData(["similar-jobs", "b", 1])).toEqual({ jobs: [saved] });
    expect(qc.getQueryData(["company-jobs", "c1", 1])).toEqual({ jobs: [saved, b] });
    expect(qc.getQueryData(["companies-list"])).toEqual({ result: [a] });
    expect(qc.getQueryState(["featured-jobs"])!.dataUpdatedAt).toBe(1000);
  });

  it("a confirmed unsave leaves the Saved tab once, also when repeated", () => {
    const qc = new QueryClient();
    qc.setQueryData(["saved-jobs"], { pages: [{ result: [a], total_count: 12 }, { result: [b], total_count: 12 }] });
    applyConfirmedSave(qc, { jobId: "b", saved: false });
    applyConfirmedSave(qc, { jobId: "b", saved: false });
    expect(qc.getQueryData(["saved-jobs"])).toEqual({
      pages: [{ result: [a], total_count: 11 }, { result: [], total_count: 11 }],
    });
  });
});

describe("filterJobs", () => {
  const jobs = [
    { id: "1", title: "Audit Trainee", company_id: "7", company_name: "Acme", job_sector: "Finance", employment_type: "Full time", location: ["London", "Leeds"] },
    { id: "2", title: "Designer", company_id: "masked", company_name: "Brightwave", job_sector: "Media", employment_type: "part_time", location: ["Paris"] },
    { id: "3", title: "Paralegal", company_id: "9", company_name: "Acme", job_sector: "Law", employment_type: "FT", location: null },
  ];
  const options = {
    company: [{ id: 7, name: "Acme" }, { id: 8, name: "Brightwave" }, { id: 9, name: "Acme" }],
    employment_type: [{ name: "FT", label: "Full-time" }, { name: "part_time", label: "Part-time" }],
  };
  const ids = (search: string, picked: Partial<JobFilters> = {}, known: typeof options | undefined = options) =>
    filterJobs(jobs, search, { ...EMPTY_JOB_FILTERS, ...picked }, known).map((job) => job.id);

  it("searches title, company, sector and location, in any case, without outer spaces", () => {
    expect([ids(" AUDIT "), ids("brightWAVE"), ids("law"), ids("leeds"), ids("nothing")])
      .toEqual([["1"], ["2"], ["3"], ["1"], []]);
    expect([ids("   "), ids("z")]).toEqual([["1", "2", "3"], ["1", "2", "3"]]);
  });

  it("employment type: the label or the backend's name, however it is written", () => {
    expect(ids("", { employment_type: ["Full-time"] })).toEqual(["1", "3"]);
    expect(ids("", { employment_type: ["Part-time"] })).toEqual(["2"]);
    expect(filterJobs(jobs, "", { ...EMPTY_JOB_FILTERS, employment_type: ["Part-time"] })).toHaveLength(1);
  });

  it("company: by id; by name only when the filter list does not know the job's id", () => {
    expect(ids("", { company_id: ["7"] })).toEqual(["1"]);
    expect(ids("", { company_id: ["8"] })).toEqual(["2"]);
  });

  it("combines everything that is picked", () => {
    expect(ids("", { job_location: ["Leeds", "Paris"] })).toEqual(["1", "2"]);
    expect(ids("", { job_location: ["Leeds", "Paris"], jobsector: ["Media"] })).toEqual(["2"]);
    expect(ids("audit", { jobsector: ["Media"] })).toEqual([]);
  });
});
