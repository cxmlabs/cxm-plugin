import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nudgeText, scanTerraform } from '../plugin/src/lib/tf-scan.js';

const TF = `
provider "aws" { region = "eu-west-3" }
resource "aws_instance" "web" { instance_type = "m5.large" }
resource "aws_db_instance" "db" { instance_class = "db.r5.large" engine = "postgres" }
resource "aws_elasticache_replication_group" "c" { node_type = "cache.r6g.large" }
`;

test('scan finds ec2 / rds / elasticache instances + region', () => {
  const { instances, region } = scanTerraform(TF);
  assert.equal(region, 'eu-west-3');
  const byType = Object.fromEntries(instances.map((i) => [i.instanceType, i.service]));
  assert.equal(byType['m5.large'], 'ec2');
  assert.equal(byType['db.r5.large'], 'rds');
  assert.equal(byType['cache.r6g.large'], 'elasticache');
});

test('scan dedups and handles empty', () => {
  assert.deepEqual(scanTerraform('').instances, []);
  const dup = scanTerraform('a = "x"\ninstance_type = "m5.large"\ninstance_type = "m5.large"');
  assert.equal(dup.instances.length, 1);
});

test('nudge mentions the instances or is empty', () => {
  assert.equal(nudgeText({ instances: [], region: null }), '');
  const n = nudgeText(scanTerraform(TF));
  assert.match(n, /m5\.large/);
  assert.match(n, /cxm price/);
});

const GCE = `
resource "google_compute_instance" "web" {
  machine_type = "e2-standard-4"
  zone         = "us-central1-a"
}
`;

test('scan finds a Google Cloud Platform machine type and the region of its zone', () => {
  const scan = scanTerraform(GCE);
  assert.deepEqual(scan.instances, [{ service: 'gce', instanceType: 'e2-standard-4' }]);
  assert.equal(scan.region, 'us-central1');
  assert.match(nudgeText(scan), /cxm price --service gce --instance-type e2-standard-4 --region us-central1`/);
  assert.doesNotMatch(nudgeText(scan), /Savings Plan|ARN/);
});

test('an explicit region wins over a zone, and a zone with no machine type gives no region', () => {
  assert.equal(scanTerraform(`${GCE}\nregion = "europe-west1"`).region, 'europe-west1');
  assert.equal(scanTerraform('zone = "us-central1-a"').region, null);
});

test('the AWS availability_zone key gives no region', () => {
  const scan = scanTerraform('resource "aws_instance" "a" {\n  instance_type = "m5.large"\n  availability_zone = "eu-west-3a"\n}');
  assert.equal(scan.region, null);
  assert.match(nudgeText(scan), /--region <region>/);
});

test('a mixed file prices the AWS instance with a placeholder region', () => {
  const scan = scanTerraform(`resource "aws_instance" "a" {\n  instance_type = "m5.large"\n}\n${GCE}`);
  assert.equal(scan.region, null);
  assert.match(nudgeText(scan), /--service ec2 --instance-type m5\.large --region <region>/);
});

test('source_region and a region variable are not the region of the resource', () => {
  const rds = (r) => `resource "aws_db_instance" "d" {\n  instance_class = "db.r5.large"\n  ${r}\n}`;
  assert.equal(scanTerraform(rds('source_region = "us-east-1"')).region, null);
  assert.equal(scanTerraform(rds('region = "${var.region}"')).region, null);
});

test('the AWS nudge still asks for the Savings Plan rate', () => {
  assert.match(nudgeText(scanTerraform('instance_type = "m5.large"')), /Savings Plan/);
});
