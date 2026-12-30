package com.campuspass.activity.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.campuspass.activity.entity.Activity;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.time.LocalDateTime;

@Mapper
public interface ActivityMapper extends BaseMapper<Activity> {

    /**
     * 审核状态条件更新：只有当前状态等于 from 时才改成 to（approve / reject：PENDING → APPROVED / REJECTED）。
     */
    @Update("UPDATE activity SET status = #{to}, reject_reason = #{rejectReason}, updated_at = NOW() "
            + "WHERE id = #{id} AND status = #{from}")
    int updateStatusIf(@Param("id") Long id,
                       @Param("from") String from,
                       @Param("to") String to,
                       @Param("rejectReason") String rejectReason);

    /**
     * 提交 / 重新提交审核（DRAFT 或 REJECTED → PENDING，同时清空驳回原因），返回影响行数。
     * 条件带 start_time > NOW()：开始时间已过的活动不能提交，须先编辑修改时间。
     */
    @Update("UPDATE activity SET status = #{to}, reject_reason = #{rejectReason}, updated_at = NOW() "
            + "WHERE id = #{id} AND status IN ('DRAFT', 'REJECTED') AND start_time > NOW()")
    int updateStatusIfEditable(@Param("id") Long id,
                               @Param("to") String to,
                               @Param("rejectReason") String rejectReason);

    /**
     * 编辑活动（草稿或已驳回可编辑）：条件更新字段，返回影响行数。
     */
    @Update("UPDATE activity SET title = #{title}, description = #{description}, location = #{location}, "
            + "start_time = #{startTime}, end_time = #{endTime}, updated_at = NOW() "
            + "WHERE id = #{id} AND status IN ('DRAFT', 'REJECTED')")
    int updateEditableFields(@Param("id") Long id,
                             @Param("title") String title,
                             @Param("description") String description,
                             @Param("location") String location,
                             @Param("startTime") LocalDateTime startTime,
                             @Param("endTime") LocalDateTime endTime);

    /**
     * 审核通过（PENDING → APPROVED）：条件带 start_time > NOW()，开始时间已过不能通过审核（仍可驳回）。
     */
    @Update("UPDATE activity SET status = #{to}, reject_reason = #{rejectReason}, updated_at = NOW() "
            + "WHERE id = #{id} AND status = 'PENDING' AND start_time > NOW()")
    int updateStatusIfPendingNotStarted(@Param("id") Long id,
                                        @Param("to") String to,
                                        @Param("rejectReason") String rejectReason);

    /**
     * 当前读（加锁读）：绕过事务快照，拿到别人已提交的最新状态，用于状态冲突时写 message。
     */
    @Select("SELECT * FROM activity WHERE id = #{id} FOR UPDATE")
    Activity selectByIdForUpdate(@Param("id") Long id);
}
