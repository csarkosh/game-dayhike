# What a named owner's machines are made from (tools/rig/session.sh up --name):
# a launch template holding everything a copy of the machine has. Those
# machines are launched and ended by the script, outside this state, so that one
# session's apply, which reconciles every machine the state holds, can neither
# end nor replace another session's. They share the network, the identity, the
# image and the daily backstop (sweep.tf).
#
# Only with an image (var.image_id): the idle watchdog is part of the image and
# not of the start-up script, and a machine without it would bill until its run
# cap.
#
# Their Name tag is not the module's: the data source that reads "the machines
# of this module" (instance.tf) must never count them. The script sets their
# tags at launch (Name, purpose, owner, rig, max-run-minutes), so the template
# carries none for the instance.

locals {
  owned_name = "${local.name}-owned"

  # The first machine's script, writing the password to a parameter of this
  # machine's own, `<password_parameter>-owned-<owner>-<rig>`, which the role's
  # policy already allows. One template serves every named rig, so the name is
  # read at boot from the machine's tags. It cannot be one name for all: two
  # machines made together write in the same second, one write is lost, and that
  # machine's set-up fails before its desktop is logged on (seen 2026-12-02).
  # A tag that cannot be read must not stop the script, whose next act is to arm
  # the stop timer, so the name then ends in a random number.
  owned_parameter_line = join("", [
    "$PasswordParameter = '${var.password_parameter}-owned-' + $(try { ",
    "$h = @{ 'X-aws-ec2-metadata-token' = \"$(Invoke-RestMethod -Method Put -Uri 'http://169.254.169.254/latest/api/token' -Headers @{ 'X-aws-ec2-metadata-token-ttl-seconds' = '60' } -TimeoutSec 5 -UseBasicParsing)\" }; ",
    "('owner', 'rig' | ForEach-Object { Invoke-RestMethod -Uri \"http://169.254.169.254/latest/meta-data/tags/instance/$_\" -Headers $h -TimeoutSec 5 -UseBasicParsing }) -join '-' ",
    "} catch { \"unread-$(Get-Random)\" })",
  ])

  owned_setup_script = replace(local.setup_script, "$PasswordParameter = '${var.password_parameter}'", local.owned_parameter_line)

  owned_user_data = replace(local.user_data, base64gzip(local.setup_script), base64gzip(local.owned_setup_script))
}

resource "aws_launch_template" "owned" {
  count = var.image_id != null ? 1 : 0

  name                   = local.owned_name
  description            = "A named owner's rented Windows GPU machine (tools/rig/session.sh up --name)"
  update_default_version = true

  image_id      = var.image_id
  instance_type = var.instance_type
  user_data     = base64encode(local.owned_user_data)

  instance_initiated_shutdown_behavior = "terminate"

  iam_instance_profile {
    name = aws_iam_instance_profile.test_rig.name
  }

  network_interfaces {
    device_index          = 0
    subnet_id             = aws_subnet.test_rig.id
    security_groups       = [aws_security_group.test_rig.id]
    delete_on_termination = "true"
  }

  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
    instance_metadata_tags      = "enabled"
  }

  block_device_mappings {
    device_name = "/dev/sda1"

    ebs {
      volume_type           = "gp3"
      volume_size           = var.disk_size_gb
      encrypted             = "true"
      delete_on_termination = "true"
    }
  }

  tag_specifications {
    resource_type = "volume"
    tags          = merge(var.tags, { Name = local.owned_name })
  }

  # The template's own tag, which the script reads to set the machine's.
  tags = {
    Name            = local.owned_name
    max-run-minutes = tostring(local.max_run_minutes)
  }

  lifecycle {
    precondition {
      condition     = strcontains(local.owned_setup_script, local.owned_parameter_line)
      error_message = "setup.ps1 no longer sets $PasswordParameter on a line of its own, so the owned machines would all write one parameter."
    }

    precondition {
      condition     = length(local.owned_user_data) <= 16384
      error_message = "The owned machines' start-up script is ${length(local.owned_user_data)} bytes; EC2 user data is capped at 16384."
    }
  }

  depends_on = [
    aws_iam_role_policy.test_rig,
    aws_iam_role_policy_attachments_exclusive.test_rig,
    aws_iam_role_policies_exclusive.test_rig,
    aws_route_table_association.test_rig,
  ]
}
