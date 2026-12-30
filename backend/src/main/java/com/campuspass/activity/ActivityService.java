package com.campuspass.activity;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.campuspass.activity.dto.ActivityCardView;
import com.campuspass.activity.dto.ActivityCreateRequest;
import com.campuspass.activity.dto.ActivityView;
import com.campuspass.activity.dto.PublicActivityView;
import com.campuspass.activity.dto.TicketTypeRequest;
import com.campuspass.activity.dto.TicketTypeView;
import com.campuspass.activity.entity.Activity;
import com.campuspass.activity.entity.TicketType;
import com.campuspass.activity.mapper.ActivityMapper;
import com.campuspass.activity.mapper.TicketTypeMapper;
import com.campuspass.common.ApiException;
import com.campuspass.common.PageResult;
import com.campuspass.security.AuthPrincipal;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@Service
public class ActivityService {

    private final ActivityMapper activityMapper;
    private final TicketTypeMapper ticketTypeMapper;

    public ActivityService(ActivityMapper activityMapper, TicketTypeMapper ticketTypeMapper) {
        this.activityMapper = activityMapper;
        this.ticketTypeMapper = ticketTypeMapper;
    }

    @Transactional
    public ActivityView create(AuthPrincipal principal, ActivityCreateRequest request) {
        validate(request);

        Activity activity = new Activity();
        activity.setOrganizerId(principal.id());
        activity.setStatus(ActivityStatus.DRAFT);
        activity.setRejectReason("");
        activity.setCreatedAt(LocalDateTime.now());
        activity.setUpdatedAt(LocalDateTime.now());
        applyFields(activity, request);
        activityMapper.insert(activity);

        List<TicketType> types = insertTicketTypes(activity.getId(), request.ticketTypes());
        return toView(activity, types);
    }

    public PageResult<ActivityCardView> listPublic(String keyword, long page, long size) {
        if (page < 1) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "page 必须大于 0");
        }
        if (size < 1 || size > 50) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "size 必须在 1 到 50 之间");
        }
        String kw = keyword == null ? "" : keyword.trim();
        Page<Activity> result = activityMapper.selectPage(new Page<>(page, size),
                new LambdaQueryWrapper<Activity>()
                        .eq(Activity::getStatus, ActivityStatus.APPROVED)
                        .like(!kw.isEmpty(), Activity::getTitle, kw)
                        .orderByAsc(Activity::getStartTime)
                        .orderByDesc(Activity::getId));
        List<ActivityCardView> items = result.getRecords().stream()
                .map(a -> new ActivityCardView(a.getId(), a.getTitle(), a.getLocation(),
                        a.getStartTime(), a.getEndTime()))
                .toList();
        long pages = (result.getTotal() + size - 1) / size;
        return new PageResult<>(items, result.getTotal(), page, size, pages);
    }

    public PublicActivityView detailPublic(Long id) {
        Activity activity = requireExists(id);
        if (!ActivityStatus.APPROVED.equals(activity.getStatus())) {
            throw new ApiException(HttpStatus.NOT_FOUND, "活动不存在");
        }
        List<TicketTypeView> typeViews = ticketTypeMapper.selectList(new LambdaQueryWrapper<TicketType>()
                        .eq(TicketType::getActivityId, id)
                        .orderByAsc(TicketType::getId))
                .stream()
                .map(t -> new TicketTypeView(t.getId(), t.getName(), t.getPrice(), t.getStock(), t.getRemaining()))
                .toList();
        return new PublicActivityView(activity.getId(), activity.getTitle(), activity.getDescription(),
                activity.getLocation(), activity.getStartTime(), activity.getEndTime(), typeViews);
    }

    public List<ActivityView> listOwn(AuthPrincipal principal, String status, String keyword) {
        LambdaQueryWrapper<Activity> wrapper = new LambdaQueryWrapper<Activity>()
                .eq(Activity::getOrganizerId, principal.id())
                .orderByDesc(Activity::getId);
        if (status != null && !status.isBlank()) {
            wrapper.eq(Activity::getStatus, status.trim());
        }
        if (keyword != null && !keyword.isBlank()) {
            wrapper.like(Activity::getTitle, keyword.trim());
        }
        List<Activity> activities = activityMapper.selectList(wrapper);
        return toViews(activities);
    }

    public ActivityView detailOwn(Long id, AuthPrincipal principal) {
        return toView(requireOwned(id, principal));
    }

    @Transactional
    public ActivityView update(Long id, AuthPrincipal principal, ActivityCreateRequest request) {
        Activity activity = requireOwned(id, principal);
        validate(request);

        int updated = activityMapper.updateEditableFields(id,
                request.title().trim(),
                request.description() == null ? "" : request.description().trim(),
                request.location().trim(),
                request.startTime(),
                request.endTime());
        if (updated == 0) {
            throw statusConflict(id);
        }
        applyFields(activity, request);

        ticketTypeMapper.delete(new LambdaQueryWrapper<TicketType>()
                .eq(TicketType::getActivityId, activity.getId()));
        List<TicketType> types = insertTicketTypes(activity.getId(), request.ticketTypes());
        return toView(activity, types);
    }

    @Transactional
    public ActivityView submit(Long id, AuthPrincipal principal) {
        Activity activity = requireOwned(id, principal);

        int updated = activityMapper.updateStatusIfEditable(id, ActivityStatus.PENDING, "");
        if (updated == 0) {
            Activity latest = activityMapper.selectByIdForUpdate(id);
            if (latest != null
                    && (ActivityStatus.DRAFT.equals(latest.getStatus()) || ActivityStatus.REJECTED.equals(latest.getStatus()))) {
                // 状态可提交但影响 0 行：只可能是开始时间已过（条件里的 start_time > NOW() 不满足）
                throw new ApiException(HttpStatus.BAD_REQUEST, "活动开始时间已过，请先编辑修改开始时间");
            }
            throw statusConflict(id);
        }
        activity.setStatus(ActivityStatus.PENDING);
        activity.setRejectReason("");
        return toView(activity);
    }

    public List<ActivityView> listForAdmin(String status) {
        LambdaQueryWrapper<Activity> wrapper = new LambdaQueryWrapper<Activity>()
                .orderByDesc(Activity::getId);
        if (status != null && !status.isBlank()) {
            wrapper.eq(Activity::getStatus, status.trim());
        }
        return toViews(activityMapper.selectList(wrapper));
    }

    @Transactional
    public ActivityView approve(Long id) {
        Activity activity = requireExists(id);
        int updated = activityMapper.updateStatusIfPendingNotStarted(id, ActivityStatus.APPROVED, "");
        if (updated == 0) {
            Activity latest = activityMapper.selectByIdForUpdate(id);
            if (latest != null && ActivityStatus.PENDING.equals(latest.getStatus())) {
                // 状态是 PENDING 但影响 0 行：只可能是开始时间已过（条件里的 start_time > NOW() 不满足）
                throw new ApiException(HttpStatus.BAD_REQUEST, "活动开始时间已过，不能通过审核");
            }
            throw statusConflict(id);
        }
        activity.setStatus(ActivityStatus.APPROVED);
        activity.setRejectReason("");
        return toView(activity);
    }

    @Transactional
    public ActivityView reject(Long id, String reason) {
        Activity activity = requireExists(id);
        String trimmed = reason.trim();
        int updated = activityMapper.updateStatusIf(id, ActivityStatus.PENDING, ActivityStatus.REJECTED, trimmed);
        if (updated == 0) {
            throw statusConflict(id);
        }
        activity.setStatus(ActivityStatus.REJECTED);
        activity.setRejectReason(trimmed);
        return toView(activity);
    }

    private void validate(ActivityCreateRequest request) {
        if (!request.endTime().isAfter(request.startTime())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "结束时间必须晚于开始时间");
        }
        if (!request.startTime().isAfter(LocalDateTime.now())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "开始时间必须晚于当前时间");
        }
        Set<String> names = new HashSet<>();
        for (TicketTypeRequest type : request.ticketTypes()) {
            String name = type.name().trim();
            if (!names.add(name)) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "票种名称重复：" + name);
            }
        }
    }

    private void applyFields(Activity activity, ActivityCreateRequest request) {
        activity.setTitle(request.title().trim());
        activity.setDescription(request.description() == null ? "" : request.description().trim());
        activity.setLocation(request.location().trim());
        activity.setStartTime(request.startTime());
        activity.setEndTime(request.endTime());
    }

    private List<TicketType> insertTicketTypes(Long activityId, List<TicketTypeRequest> requests) {
        List<TicketType> types = new ArrayList<>();
        for (TicketTypeRequest request : requests) {
            TicketType type = new TicketType();
            type.setActivityId(activityId);
            type.setName(request.name().trim());
            type.setPrice(request.price());
            type.setStock(request.stock());
            type.setRemaining(request.stock());
            ticketTypeMapper.insert(type);
            types.add(type);
        }
        return types;
    }

    private Activity requireExists(Long id) {
        Activity activity = activityMapper.selectById(id);
        if (activity == null) {
            throw new ApiException(HttpStatus.NOT_FOUND, "活动不存在");
        }
        return activity;
    }

    private Activity requireOwned(Long id, AuthPrincipal principal) {
        Activity activity = requireExists(id);
        if (!activity.getOrganizerId().equals(principal.id())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "只能操作自己的活动");
        }
        return activity;
    }

    private ApiException statusConflict(Long id) {
        // 条件更新影响 0 行说明被并发事务抢先改了；普通 select 受 REPEATABLE READ 快照影响会读到旧状态，
        // 所以用 FOR UPDATE 当前读拿最新已提交状态。
        Activity latest = activityMapper.selectByIdForUpdate(id);
        String status = latest == null ? "未知" : latest.getStatus();
        return new ApiException(HttpStatus.CONFLICT, "当前状态为 " + status + "，不允许该操作");
    }

    private List<ActivityView> toViews(List<Activity> activities) {
        if (activities.isEmpty()) {
            return List.of();
        }
        List<Long> ids = activities.stream().map(Activity::getId).toList();
        Map<Long, List<TicketType>> grouped = ticketTypeMapper.selectList(
                        new LambdaQueryWrapper<TicketType>()
                                .in(TicketType::getActivityId, ids)
                                .orderByAsc(TicketType::getId))
                .stream()
                .collect(Collectors.groupingBy(TicketType::getActivityId));
        return activities.stream()
                .map(activity -> toView(activity, grouped.getOrDefault(activity.getId(), List.of())))
                .toList();
    }

    private ActivityView toView(Activity activity) {
        List<TicketType> types = ticketTypeMapper.selectList(new LambdaQueryWrapper<TicketType>()
                .eq(TicketType::getActivityId, activity.getId())
                .orderByAsc(TicketType::getId));
        return toView(activity, types);
    }

    private ActivityView toView(Activity activity, List<TicketType> types) {
        List<TicketTypeView> typeViews = types.stream()
                .map(type -> new TicketTypeView(type.getId(), type.getName(), type.getPrice(),
                        type.getStock(), type.getRemaining()))
                .toList();
        return new ActivityView(activity.getId(), activity.getOrganizerId(), activity.getTitle(),
                activity.getDescription(), activity.getLocation(), activity.getStartTime(),
                activity.getEndTime(), activity.getStatus(), activity.getRejectReason(),
                typeViews, activity.getCreatedAt());
    }
}
