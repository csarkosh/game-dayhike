# The second guard against a forgotten machine (the first is inside Windows:
# setup.ps1's shutdown task, max_run_hours after each boot). Once a day, from
# outside, EventBridge Scheduler starts a Step Functions state machine that asks
# EC2 for every machine tagged purpose = test-rig and ends them: this state's
# and a named owner's alike (owners.tf), so a machine whose start-up script
# never ran is still ended within a day, whoever launched it. Until 2026-12-02
# the schedule named this state's instance ids and ended nothing else.
#
# Nothing here bills while idle: a state machine costs nothing to keep, and its
# few state transitions a day are inside Step Functions' free tier.

locals {
  sweep_name = "${local.name}-sweep"

  sweep_definition = jsonencode({
    Comment = "Ends every machine tagged purpose = test-rig"
    StartAt = "Find"
    States = {
      Find = {
        Type     = "Task"
        Resource = "arn:aws:states:::aws-sdk:ec2:describeInstances"
        Parameters = {
          Filters = [
            { Name = "tag:purpose", Values = [var.tags.purpose] },
            { Name = "instance-state-name", Values = ["pending", "running", "stopping", "stopped"] },
          ]
        }
        ResultSelector = { "ids.$" = "$.Reservations[*].Instances[*].InstanceId" }
        Retry          = [{ ErrorEquals = ["States.ALL"], IntervalSeconds = 30, MaxAttempts = 5, BackoffRate = 2 }]
        Next           = "Any"
      }
      Any = {
        Type    = "Choice"
        Choices = [{ Variable = "$.ids[0]", IsPresent = true, Next = "End" }]
        Default = "None"
      }
      End = {
        Type       = "Task"
        Resource   = "arn:aws:states:::aws-sdk:ec2:terminateInstances"
        Parameters = { "InstanceIds.$" = "$.ids" }
        Retry      = [{ ErrorEquals = ["States.ALL"], IntervalSeconds = 30, MaxAttempts = 5, BackoffRate = 2 }]
        End        = true
      }
      None = { Type = "Succeed" }
    }
  })

  assume_states_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRole"
      Principal = { Service = "states.amazonaws.com" }
      Condition = { StringEquals = { "aws:SourceAccount" = data.aws_caller_identity.current.account_id } }
    }]
  })

  # List instances (EC2 allows no narrower resource for that), and end the
  # tagged ones only.
  sweep_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = "ec2:DescribeInstances"
        Resource = "*"
      },
      {
        Effect    = "Allow"
        Action    = "ec2:TerminateInstances"
        Resource  = "${local.arn_prefix}:ec2:${var.region}:${data.aws_caller_identity.current.account_id}:instance/*"
        Condition = { StringEquals = { "aws:ResourceTag/purpose" = var.tags.purpose } }
      },
    ]
  })

  # The scheduler's role may start the sweep and do nothing else.
  backstop_policy = var.backstop_stop_schedule == null ? null : jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "states:StartExecution"
      Resource = aws_sfn_state_machine.sweep[0].arn
    }]
  })
}

resource "aws_iam_role" "sweep" {
  count = var.backstop_stop_schedule != null ? 1 : 0

  name                  = local.sweep_name
  description           = "Ends every rented test machine once a day"
  assume_role_policy    = local.assume_states_policy
  force_detach_policies = true
}

resource "aws_iam_role_policy" "sweep" {
  count = var.backstop_stop_schedule != null ? 1 : 0

  name   = local.sweep_name
  role   = aws_iam_role.sweep[0].id
  policy = local.sweep_policy
}

resource "aws_iam_role_policy_attachments_exclusive" "sweep" {
  count = var.backstop_stop_schedule != null ? 1 : 0

  role_name   = aws_iam_role.sweep[0].name
  policy_arns = []
}

resource "aws_iam_role_policies_exclusive" "sweep" {
  count = var.backstop_stop_schedule != null ? 1 : 0

  role_name    = aws_iam_role.sweep[0].name
  policy_names = [aws_iam_role_policy.sweep[0].name]
}

resource "aws_sfn_state_machine" "sweep" {
  count = var.backstop_stop_schedule != null ? 1 : 0

  name       = local.sweep_name
  role_arn   = aws_iam_role.sweep[0].arn
  definition = local.sweep_definition

  depends_on = [aws_iam_role_policy.sweep]
}

resource "aws_iam_role" "backstop" {
  count = var.backstop_stop_schedule != null ? 1 : 0

  name                  = "${local.name}-backstop-stop"
  description           = "Starts the daily sweep of the rented test machines"
  assume_role_policy    = local.assume_scheduler_policy
  force_detach_policies = true
}

resource "aws_iam_role_policy_attachments_exclusive" "backstop" {
  count = var.backstop_stop_schedule != null ? 1 : 0

  role_name   = aws_iam_role.backstop[0].name
  policy_arns = []
}

resource "aws_iam_role_policies_exclusive" "backstop" {
  count = var.backstop_stop_schedule != null ? 1 : 0

  role_name    = aws_iam_role.backstop[0].name
  policy_names = [aws_iam_role_policy.backstop[0].name]
}

resource "aws_iam_role_policy" "backstop" {
  count = var.backstop_stop_schedule != null ? 1 : 0

  name   = "${local.name}-backstop-stop"
  role   = aws_iam_role.backstop[0].id
  policy = local.backstop_policy
}

resource "aws_scheduler_schedule" "backstop" {
  count = var.backstop_stop_schedule != null ? 1 : 0

  name                         = "${local.name}-backstop-stop"
  description                  = "Ends every rented test machine that still exists"
  schedule_expression          = var.backstop_stop_schedule
  schedule_expression_timezone = "UTC"

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = aws_sfn_state_machine.sweep[0].arn
    role_arn = aws_iam_role.backstop[0].arn
    input    = "{}"
  }

  depends_on = [aws_iam_role_policy.backstop]
}
