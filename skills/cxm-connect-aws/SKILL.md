---
name: cxm-connect-aws
description: Use when the user wants to connect an AWS account or an AWS Organization to CloudExMachina from their infrastructure code, or when the cxm-connect skill hands off an AWS connection.
---

# Connect AWS to CloudExMachina

**Read `../cxm-shared-rules.md` first** (the path is relative to this skill's base directory).
It holds how to query CXM and how to answer, for every CXM skill. Follow it in every answer.

You need the scope (one account or an AWS Organization), the IaC folder and the cost export bucket.
The `cxm-connect` skill collects them. If you start here, ask for the missing ones first.

If you start here without the `cxm-connect` hand-off, ask for a "yes" after the inputs:
say that you write the module in `<IaC folder>/cxm`, and that `terraform plan` reads the AWS account.
Then ask: "Write the module and run terraform plan? (yes/no)". Continue only on an explicit "yes". On any other answer, stop.

This skill has four stops. Do not skip one: **plan**, **permissions**, **yes**, **suggest commit**.

## 1. Get our values

Run `cxm connect values --cloud aws`. It prints `{organization, cloud, cxm_aws_account_id, cxm_external_id}`.
Use these values as they are. Never invent or guess a value.

## 2. Write our integration module

Write our standard module only. Never write other module content.

- **Terraform:** if `<IaC folder>/cxm` holds a `.tf` file that you did not write, stop and ask the user where to put the code: the plan must cover only our module.
  Then copy `cxm.tf.template` (in this skill's base directory) to `<IaC folder>/cxm/main.tf`.
  Replace each `{{placeholder}}`:
  - `{{cxm_aws_account_id}}`, `{{cxm_external_id}}`: from `cxm connect values`.
  - `{{role_prefix}}`: `cxm`, unless the user asks for another prefix for the role names.
  - `{{cur_bucket_name}}`, `{{cur_bucket_region}}`: the bucket of the cost export, and its region.
  - `{{lone_account}}`: `true` for one account, `false` for an AWS Organization.
  - `{{account}}`: "your AWS account" for one account, "your management account" for an AWS Organization.
  Set the provider credentials (`profile` or `assume_role`) the same way as the other providers of the user's Terraform.
- **State:** `<IaC folder>/cxm` is a separate Terraform root. Copy the `backend` block of the user's Terraform to `<IaC folder>/cxm/backend.tf`, with a distinct state key (for example `cxm/terraform.tfstate`).
  If the user's Terraform has no remote backend, stop and ask where to keep the state. A local state stays on this machine, and a run from another clone creates the roles again.
- **No IaC:** offer a new folder (for example `./cxm-integration`) as the IaC folder, with the module and a local backend, and warn that the state stays on this machine. Or offer the AWS setup page of the CloudExMachina web app.
- **CloudFormation:** the plugin has no CloudFormation template yet. Offer Terraform, or the AWS setup page of the CloudExMachina web app.
- **Cost export to create:** the module needs an existing hourly cost export with resource IDs. Tell the user to create it first, then continue with its bucket.

## 3. Plan (stop 1)

In `<IaC folder>/cxm`, run `terraform init` and then `terraform plan -out=cxm-plan`.
If the plan fails, show the error and stop. Do not change the module to make it pass.

## 4. Permissions (stop 2)

From the plan, list each role it creates, in plain words: which account, what it can read, and why.
Say that the roles trust our AWS account only. Say that each call must carry your external ID.
Name each write permission, for example the permission to buy commitments. Then give the count to add, change and destroy.

## 5. Yes (stop 3)

Ask: "Apply this plan? (yes/no)". Run `terraform apply cxm-plan` only on an explicit "yes". Then delete the plan file `cxm-plan`.
On any other answer, apply nothing, delete `cxm-plan`, and say the code stays in the folder for later. Then stop: skip steps 6 and 7.

## 6. Suggest a commit (stop 4)

Suggest a commit command, for example `git add <IaC folder>/cxm/main.tf <IaC folder>/cxm/backend.tf <IaC folder>/cxm/.terraform.lock.hcl && git commit -m "Connect AWS to CloudExMachina"`.
If `.gitignore` does not exclude `.terraform/`, `*.tfstate`, `*.tfstate.*` and `cxm-plan`, say so first. Never commit or push yourself.

## 7. Register

Say that the connection will be registered with CloudExMachina, and ask "Register now? (yes/no)". Continue only on an explicit "yes".
Then run `terraform output -json cxm_integration`. Its `root_account_id` is the account where the roles are.
Read `cxm connect register --help`, then run `cxm connect register --cloud aws --account-id <root_account_id> --cur-bucket <bucket> --role-prefix <prefix>`.
Add `--lone-account` for one account.
It prints `{datasource_id, check, details}`, where `details` holds `errors` and `warnings`. It exits 0 only when the check passed.

- Check passed: say that AWS is connected, and that the first data arrives after the first collection.
- Check failed: say what failed, in plain words from the errors in `details`, and the one action that fixes it. Do not retry in a loop.
- Permission refused: the user needs the role that manages the organization settings. Tell them to ask an owner of the organization.
- `MFA_REQUIRED`: tell the user to sign in again with `cxm login`, then run the register command again.
