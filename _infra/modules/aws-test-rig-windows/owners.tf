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

  # The first machine's script with a password parameter of the owned machines'
  # own, `<password_parameter>-owned`, which the role's policy already allows.
  # They all write the same one, so it holds the last booted's password.
  owned_setup_script = replace(replace(templatefile("${path.module}/setup.ps1", {
    region             = var.region
    desktop_user       = var.desktop_user
    password_parameter = "${var.password_parameter}-owned"
    display_width      = var.display_width
    display_height     = var.display_height
  }), "/(?m)^[ \\t]*#.*\\r?\\n/", ""), "/(?m)^[ \\t]*\\r?\\n/", "")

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
